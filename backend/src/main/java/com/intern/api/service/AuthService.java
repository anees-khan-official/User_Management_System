package com.intern.api.service;

import com.intern.api.dto.AuthDtos.*;
import com.intern.api.exception.AuthException;
import com.intern.api.exception.DuplicateEmailException;
import com.intern.api.model.Account;
import com.intern.api.model.RefreshToken;
import com.intern.api.model.Role;
import com.intern.api.repository.AccountRepository;
import com.intern.api.repository.RefreshTokenRepository;
import com.intern.api.exception.LoginFailedException;
import com.intern.api.exception.LoginLockedException;
import com.intern.api.security.CaptchaService;
import com.intern.api.security.JwtService;
import com.intern.api.security.LoginProtectionService;
import com.intern.api.security.SecurityProperties;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;

@Service
public class AuthService {

    private static final SecureRandom RANDOM = new SecureRandom();

    private final AccountRepository accounts;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final SecurityProperties props;
    private final LoginProtectionService loginProtection;
    private final CaptchaService captchaService;

    public AuthService(AccountRepository accounts, RefreshTokenRepository refreshTokens,
                       PasswordEncoder passwordEncoder, JwtService jwtService, SecurityProperties props,
                       LoginProtectionService loginProtection, CaptchaService captchaService) {
        this.accounts = accounts;
        this.refreshTokens = refreshTokens;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.props = props;
        this.loginProtection = loginProtection;
        this.captchaService = captchaService;
    }

    /** Public signup always creates a USER. Admin comes only from environment variables. */
    @Transactional
    public IssuedTokens signup(SignupRequest req) {
        String email = normalize(req.email());
        if (accounts.existsByEmail(email)) {
            throw new DuplicateEmailException("An account with this email already exists");
        }
        Account account = accounts.save(new Account(
                req.name().trim(), email, passwordEncoder.encode(req.password()), Role.USER));
        return issueTokens(account);
    }

    /**
     * Login with brute-force protection:
     * 1. locked (too many failures) -> 429, password is not even checked
     * 2. CAPTCHA required after a failure -> must be solved first
     * 3. wrong password -> failure recorded (may start a lockout)
     */
    @Transactional
    public IssuedTokens login(LoginRequest req, String clientIp) {
        String email = normalize(req.email());

        long locked = loginProtection.lockedSecondsRemaining(email, clientIp);
        if (locked > 0) {
            throw new LoginLockedException(locked);
        }

        if (loginProtection.isCaptchaRequired(email, clientIp)) {
            if (req.captchaId() == null || req.captchaAnswer() == null || req.captchaAnswer().isBlank()) {
                throw new LoginFailedException("Please complete the CAPTCHA", true);
            }
            if (!captchaService.verify(req.captchaId(), req.captchaAnswer())) {
                failAndMaybeLock(email, clientIp);
                throw new LoginFailedException("Incorrect CAPTCHA, please try again", true);
            }
        }

        Account account = accounts.findByEmail(email)
                .filter(a -> passwordEncoder.matches(req.password(), a.getPasswordHash()))
                .orElse(null);
        if (account == null) {
            failAndMaybeLock(email, clientIp);
            throw new LoginFailedException("Invalid email or password", true);
        }

        loginProtection.recordSuccess(email);
        return issueTokens(account);
    }

    private void failAndMaybeLock(String email, String clientIp) {
        loginProtection.recordFailure(email, clientIp);
        long locked = loginProtection.lockedSecondsRemaining(email, clientIp);
        if (locked > 0) {
            throw new LoginLockedException(locked);
        }
    }

    /**
     * Rotation: the presented refresh token is revoked and a new one is issued.
     * If an already-revoked token is presented again (possible theft), every
     * session of that account is revoked.
     */
    @Transactional(noRollbackFor = AuthException.class)
    public IssuedTokens refresh(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) {
            throw new AuthException("Refresh token missing");
        }
        RefreshToken stored = refreshTokens.findByTokenHash(sha256(rawToken))
                .orElseThrow(() -> new AuthException("Invalid refresh token"));

        if (stored.isRevoked()) {
            refreshTokens.revokeAllForAccount(stored.getAccount());
            throw new AuthException("Refresh token has been revoked");
        }
        if (stored.isExpired()) {
            stored.setRevoked(true);
            throw new AuthException("Refresh token expired, please log in again");
        }

        stored.setRevoked(true);
        return issueTokens(stored.getAccount());
    }

    /** Revokes the refresh token. Safe to call with a missing/unknown token. */
    @Transactional
    public void logout(String rawToken) {
        if (rawToken == null || rawToken.isBlank()) return;
        refreshTokens.findByTokenHash(sha256(rawToken)).ifPresent(t -> t.setRevoked(true));
    }

    @Transactional(readOnly = true)
    public AccountInfo me(String email) {
        return accounts.findByEmail(email)
                .map(AccountInfo::from)
                .orElseThrow(() -> new AuthException("Account not found"));
    }

    /** Remove refresh tokens that expired more than an hour ago. */
    @Scheduled(fixedDelayString = "PT1H", initialDelayString = "PT5M")
    @Transactional
    public void purgeExpiredTokens() {
        refreshTokens.deleteExpiredBefore(Instant.now().minusSeconds(3600));
    }

    private IssuedTokens issueTokens(Account account) {
        String raw = newRandomToken();
        refreshTokens.save(new RefreshToken(
                sha256(raw), account, Instant.now().plus(props.getRefreshTokenTtl())));
        AuthResponse body = new AuthResponse(
                jwtService.generateAccessToken(account),
                "Bearer",
                jwtService.accessTokenTtlSeconds(),
                AccountInfo.from(account));
        return new IssuedTokens(body, raw);
    }

    private static String newRandomToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String sha256(String value) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String normalize(String email) {
        return email.trim().toLowerCase();
    }
}
