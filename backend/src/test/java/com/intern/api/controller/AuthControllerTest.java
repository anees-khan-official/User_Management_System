package com.intern.api.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.intern.api.repository.AccountRepository;
import com.intern.api.repository.RefreshTokenRepository;
import com.intern.api.repository.UserRepository;
import com.intern.api.security.CaptchaService;
import com.intern.api.security.LoginProtectionService;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.util.Date;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthControllerTest {

    private static final String ADMIN_EMAIL = "admin@test.com";
    private static final String ADMIN_PASS = "AdminPass123";
    private static final String TEST_SECRET = "test-secret-key-that-is-at-least-32-characters-long";

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private AccountRepository accountRepository;
    @Autowired private RefreshTokenRepository refreshTokenRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private LoginProtectionService loginProtection;
    @Autowired private CaptchaService captchaService;

    @BeforeEach
    void setUp() {
        loginProtection.clearAll();
        refreshTokenRepository.deleteAll();
        accountRepository.findAll().stream()
                .filter(a -> !a.getEmail().equals(ADMIN_EMAIL))
                .forEach(accountRepository::delete);
        userRepository.deleteAll();
    }

    /* ── helpers ── */

    private MvcResult login(String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andReturn();
    }

    private MvcResult signup(String name, String email, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + name + "\",\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andReturn();
    }

    private String accessToken(MvcResult r) throws Exception {
        JsonNode json = objectMapper.readTree(r.getResponse().getContentAsString());
        return json.get("accessToken").asText();
    }

    private Cookie refreshCookie(MvcResult r) {
        return r.getResponse().getCookie("refresh_token");
    }

    /* ── login ── */

    @Test
    void adminLogin_returnsAccessTokenAndSecureHttpOnlyCookie() throws Exception {
        MvcResult r = login(ADMIN_EMAIL, ADMIN_PASS);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);

        JsonNode json = objectMapper.readTree(r.getResponse().getContentAsString());
        assertThat(json.get("accessToken").asText()).isNotBlank();
        assertThat(json.get("expiresIn").asLong()).isEqualTo(60);
        assertThat(json.get("account").get("role").asText()).isEqualTo("ADMIN");
        assertThat(json.has("refreshToken")).isFalse();

        String setCookie = r.getResponse().getHeader("Set-Cookie");
        assertThat(setCookie).contains("refresh_token=", "HttpOnly", "Secure", "SameSite=Strict",
                "Path=/api/auth", "Max-Age=120");
    }

    @Test
    void login_wrongPassword_returns401() throws Exception {
        assertThat(login(ADMIN_EMAIL, "wrong-password").getResponse().getStatus()).isEqualTo(401);
    }

    @Test
    void login_unknownEmail_returns401() throws Exception {
        assertThat(login("nobody@test.com", "whatever1").getResponse().getStatus()).isEqualTo(401);
    }

    /* ── brute-force protection: CAPTCHA + lockout ── */

    private JsonNode newCaptcha() throws Exception {
        MvcResult r = mockMvc.perform(get("/api/auth/captcha")).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return objectMapper.readTree(r.getResponse().getContentAsString());
    }

    private MvcResult loginWithCaptcha(String email, String password, String captchaId, String answer) throws Exception {
        String body = objectMapper.writeValueAsString(java.util.Map.of(
                "email", email, "password", password, "captchaId", captchaId, "captchaAnswer", answer));
        return mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body))
                .andReturn();
    }

    @Test
    void captchaEndpoint_isPublic_andReturnsPngImage() throws Exception {
        JsonNode c = newCaptcha();
        assertThat(c.get("captchaId").asText()).isNotBlank();
        assertThat(c.get("image").asText()).startsWith("data:image/png;base64,");
    }

    @Test
    void afterFailedLogin_captchaIsRequired_evenWithCorrectPassword() throws Exception {
        MvcResult fail = login(ADMIN_EMAIL, "wrong-password");
        assertThat(fail.getResponse().getStatus()).isEqualTo(401);
        assertThat(objectMapper.readTree(fail.getResponse().getContentAsString())
                .get("captchaRequired").asBoolean()).isTrue();

        MvcResult noCaptcha = login(ADMIN_EMAIL, ADMIN_PASS);
        assertThat(noCaptcha.getResponse().getStatus()).isEqualTo(401);
        assertThat(noCaptcha.getResponse().getContentAsString()).contains("CAPTCHA");
    }

    @Test
    void correctCaptcha_andCorrectPassword_logsIn() throws Exception {
        login(ADMIN_EMAIL, "wrong-password");
        JsonNode c = newCaptcha();
        String id = c.get("captchaId").asText();
        MvcResult ok = loginWithCaptcha(ADMIN_EMAIL, ADMIN_PASS, id, captchaService.peekAnswer(id).toLowerCase());
        assertThat(ok.getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void wrongCaptcha_isRejected_andCaptchaIsSingleUse() throws Exception {
        login(ADMIN_EMAIL, "wrong-password");
        JsonNode c = newCaptcha();
        String id = c.get("captchaId").asText();
        String answer = captchaService.peekAnswer(id);

        assertThat(loginWithCaptcha(ADMIN_EMAIL, ADMIN_PASS, id, "WRONG").getResponse().getStatus()).isEqualTo(401);
        // the same CAPTCHA cannot be reused, even with the right answer
        assertThat(loginWithCaptcha(ADMIN_EMAIL, ADMIN_PASS, id, answer).getResponse().getStatus()).isEqualTo(429);
    }

    @Test
    void threeFailures_lockLogin_with429_evenForCorrectPassword() throws Exception {
        assertThat(login(ADMIN_EMAIL, "wrong-1").getResponse().getStatus()).isEqualTo(401);

        String id2 = newCaptcha().get("captchaId").asText();
        assertThat(loginWithCaptcha(ADMIN_EMAIL, "wrong-2", id2, captchaService.peekAnswer(id2))
                .getResponse().getStatus()).isEqualTo(401);

        String id3 = newCaptcha().get("captchaId").asText();
        MvcResult third = loginWithCaptcha(ADMIN_EMAIL, "wrong-3", id3, captchaService.peekAnswer(id3));
        assertThat(third.getResponse().getStatus()).isEqualTo(429);
        assertThat(third.getResponse().getHeader("Retry-After")).isNotBlank();
        assertThat(objectMapper.readTree(third.getResponse().getContentAsString())
                .get("retryAfterSeconds").asLong()).isBetween(1L, 60L);

        // locked: even the right password + right CAPTCHA is refused
        String id4 = newCaptcha().get("captchaId").asText();
        assertThat(loginWithCaptcha(ADMIN_EMAIL, ADMIN_PASS, id4, captchaService.peekAnswer(id4))
                .getResponse().getStatus()).isEqualTo(429);
    }

    @Test
    void lockout_isPerEmail_otherAccountsStillWork() throws Exception {
        signup("Ali Khan", "ali@test.com", "secret123");
        loginProtection.clearAll();

        login(ADMIN_EMAIL, "wrong-1");
        String id2 = newCaptcha().get("captchaId").asText();
        loginWithCaptcha(ADMIN_EMAIL, "wrong-2", id2, captchaService.peekAnswer(id2));
        String id3 = newCaptcha().get("captchaId").asText();
        loginWithCaptcha(ADMIN_EMAIL, "wrong-3", id3, captchaService.peekAnswer(id3));

        // same IP, different account: not locked (IP limit is higher), but CAPTCHA needed
        String id = newCaptcha().get("captchaId").asText();
        assertThat(loginWithCaptcha("ali@test.com", "secret123", id, captchaService.peekAnswer(id))
                .getResponse().getStatus()).isEqualTo(200);
    }

    /* ── signup ── */

    @Test
    void signup_createsUserRole_andPasswordIsHashed() throws Exception {
        MvcResult r = signup("Ali Khan", "ali@test.com", "secret123");
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(objectMapper.readTree(r.getResponse().getContentAsString())
                .get("account").get("role").asText()).isEqualTo("USER");

        String hash = accountRepository.findByEmail("ali@test.com").orElseThrow().getPasswordHash();
        assertThat(hash).isNotEqualTo("secret123").startsWith("$2");
    }

    @Test
    void signup_duplicateEmail_returns409() throws Exception {
        signup("Ali Khan", "ali@test.com", "secret123");
        assertThat(signup("Other", "ali@test.com", "secret456").getResponse().getStatus()).isEqualTo(409);
    }

    @Test
    void signup_withAdminEmail_returns409() throws Exception {
        assertThat(signup("Fake Admin", ADMIN_EMAIL, "secret123").getResponse().getStatus()).isEqualTo(409);
    }

    /* ── authorization ── */

    @Test
    void protectedEndpoint_withoutToken_returns401() throws Exception {
        mockMvc.perform(get("/api/v1/users/1")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test
    void listUsers_withoutToken_returns200() throws Exception {
        mockMvc.perform(get("/api/v1/users")).andExpect(status().isOk());
    }

    @Test
    void createUser_withoutToken_returns401() throws Exception {
        mockMvc.perform(post("/api/v1/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Ali Khan\",\"email\":\"ali@test.com\",\"age\":24}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void protectedEndpoint_withGarbageToken_returns401() throws Exception {
        mockMvc.perform(get("/api/v1/users/1").header("Authorization", "Bearer not.a.jwt"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void expiredAccessToken_returns401() throws Exception {
        String expired = Jwts.builder()
                .issuer("user-api")
                .subject(ADMIN_EMAIL)
                .claim("role", "ADMIN")
                .issuedAt(new Date(System.currentTimeMillis() - 120_000))
                .expiration(new Date(System.currentTimeMillis() - 60_000))
                .signWith(Keys.hmacShaKeyFor(TEST_SECRET.getBytes(StandardCharsets.UTF_8)))
                .compact();
        mockMvc.perform(get("/api/v1/users/1").header("Authorization", "Bearer " + expired))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenSignedWithOtherSecret_returns401() throws Exception {
        String forged = Jwts.builder()
                .issuer("user-api")
                .subject("hacker@test.com")
                .claim("role", "ADMIN")
                .expiration(new Date(System.currentTimeMillis() + 60_000))
                .signWith(Keys.hmacShaKeyFor("another-secret-key-that-is-32-chars-or-more!"
                        .getBytes(StandardCharsets.UTF_8)))
                .compact();
        mockMvc.perform(get("/api/v1/users/1").header("Authorization", "Bearer " + forged))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void admin_canListUsers_andReadInfo() throws Exception {
        String token = accessToken(login(ADMIN_EMAIL, ADMIN_PASS));
        mockMvc.perform(get("/api/v1/users").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/info").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void user_canSaveOwnDetails_butCannotUseAdminEndpoints() throws Exception {
        String token = accessToken(signup("Ali Khan", "ali@test.com", "secret123"));

        mockMvc.perform(post("/api/v1/users")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Ali Khan\",\"email\":\"ali@test.com\",\"age\":24}"))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/v1/users/1").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
        mockMvc.perform(delete("/api/v1/users/1").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/info").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden());
    }

    @Test
    void me_returnsCurrentAccount() throws Exception {
        String token = accessToken(signup("Ali Khan", "ali@test.com", "secret123"));
        mockMvc.perform(get("/api/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value("ali@test.com"))
                .andExpect(jsonPath("$.role").value("USER"));
    }

    /* ── refresh & logout ── */

    @Test
    void refresh_issuesNewTokens_andRotatesCookie() throws Exception {
        MvcResult loginRes = login(ADMIN_EMAIL, ADMIN_PASS);
        Cookie first = refreshCookie(loginRes);

        MvcResult r = mockMvc.perform(post("/api/auth/refresh").cookie(first)).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(accessToken(r)).isNotBlank();

        Cookie second = refreshCookie(r);
        assertThat(second.getValue()).isNotEqualTo(first.getValue());

        // the new refresh token also works
        mockMvc.perform(post("/api/auth/refresh").cookie(second)).andExpect(status().isOk());
    }

    @Test
    void refresh_withoutCookie_returns401() throws Exception {
        mockMvc.perform(post("/api/auth/refresh")).andExpect(status().isUnauthorized());
    }

    @Test
    void refresh_reusingOldToken_revokesAllSessions() throws Exception {
        Cookie first = refreshCookie(login(ADMIN_EMAIL, ADMIN_PASS));
        Cookie second = refreshCookie(mockMvc.perform(post("/api/auth/refresh").cookie(first)).andReturn());

        // old token reused -> rejected
        mockMvc.perform(post("/api/auth/refresh").cookie(first)).andExpect(status().isUnauthorized());
        // and the newer token was revoked too
        mockMvc.perform(post("/api/auth/refresh").cookie(second)).andExpect(status().isUnauthorized());
    }

    @Test
    void logout_revokesRefreshToken_andClearsCookie() throws Exception {
        Cookie cookie = refreshCookie(login(ADMIN_EMAIL, ADMIN_PASS));

        MvcResult r = mockMvc.perform(post("/api/auth/logout").cookie(cookie)).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(r.getResponse().getHeader("Set-Cookie")).contains("refresh_token=", "Max-Age=0");

        mockMvc.perform(post("/api/auth/refresh").cookie(cookie)).andExpect(status().isUnauthorized());
    }
}
