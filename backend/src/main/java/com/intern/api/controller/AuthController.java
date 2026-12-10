package com.intern.api.controller;

import com.intern.api.dto.AuthDtos.*;
import com.intern.api.exception.AuthException;
import com.intern.api.security.CaptchaService;
import com.intern.api.security.SecurityProperties;
import jakarta.servlet.http.HttpServletRequest;
import com.intern.api.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final SecurityProperties props;
    private final CaptchaService captchaService;

    public AuthController(AuthService authService, SecurityProperties props, CaptchaService captchaService) {
        this.authService = authService;
        this.props = props;
        this.captchaService = captchaService;
    }

    @PostMapping("/signup")
    public ResponseEntity<AuthResponse> signup(@Valid @RequestBody SignupRequest request) {
        return withCookie(HttpStatus.CREATED, authService.signup(request));
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request,
                                              HttpServletRequest httpRequest) {
        // Behind nginx, forward-headers-strategy makes this the real client IP
        return withCookie(HttpStatus.OK, authService.login(request, httpRequest.getRemoteAddr()));
    }

    /** New image CAPTCHA (needed after a failed login). */
    @GetMapping("/captcha")
    public ResponseEntity<CaptchaService.CaptchaImage> captcha() {
        return ResponseEntity.ok()
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(captchaService.create());
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(
            @CookieValue(name = "${app.security.refresh-cookie-name:refresh_token}", required = false) String token) {
        try {
            return withCookie(HttpStatus.OK, authService.refresh(token));
        } catch (AuthException e) {
            // Clear the bad cookie, then let the exception handler return 401
            throw new CookieClearingAuthException(e.getMessage(), clearCookie());
        }
    }

    @PostMapping("/logout")
    public ResponseEntity<Map<String, String>> logout(
            @CookieValue(name = "${app.security.refresh-cookie-name:refresh_token}", required = false) String token) {
        authService.logout(token);
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, clearCookie().toString())
                .body(Map.of("message", "Logged out"));
    }

    @GetMapping("/me")
    public AccountInfo me(Authentication authentication) {
        return authService.me(authentication.getName());
    }

    private ResponseEntity<AuthResponse> withCookie(HttpStatus status, IssuedTokens tokens) {
        ResponseCookie cookie = baseCookie(tokens.refreshToken())
                .maxAge(props.getRefreshTokenTtl())
                .build();
        return ResponseEntity.status(status)
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(tokens.response());
    }

    private ResponseCookie clearCookie() {
        return baseCookie("").maxAge(Duration.ZERO).build();
    }

    private ResponseCookie.ResponseCookieBuilder baseCookie(String value) {
        return ResponseCookie.from(props.getRefreshCookieName(), value)
                .httpOnly(true)
                .secure(props.isCookieSecure())
                .sameSite("Strict")
                .path(props.getRefreshCookiePath());
    }

    /** 401 that also tells the browser to delete the refresh cookie. */
    public static class CookieClearingAuthException extends AuthException {
        private final transient ResponseCookie clearCookie;

        public CookieClearingAuthException(String message, ResponseCookie clearCookie) {
            super(message);
            this.clearCookie = clearCookie;
        }

        public ResponseCookie getClearCookie() { return clearCookie; }
    }
}
