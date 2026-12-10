package com.intern.api.security;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

/**
 * All auth settings come from environment variables (see application.yml).
 */
@ConfigurationProperties(prefix = "app.security")
public class SecurityProperties {

    /** HMAC secret for signing JWTs (HS256). Must be at least 32 bytes. */
    private String jwtSecret;

    private Duration accessTokenTtl = Duration.ofMinutes(1);
    private Duration refreshTokenTtl = Duration.ofMinutes(2);

    private String refreshCookieName = "refresh_token";
    private String refreshCookiePath = "/api/auth";
    /** Keep true in production (HTTPS). May be false only for local HTTP testing. */
    private boolean cookieSecure = true;

    /** Admin account created at startup if it does not exist. */
    private String adminEmail;
    private String adminPassword;
    private String adminName = "Administrator";

    /** Login protection: max failed attempts per email inside the time window. */
    private int loginMaxAttempts = 3;
    /** Same limit per client IP (higher, so a shared office IP is not locked by one user). */
    private int loginMaxAttemptsPerIp = 10;
    private Duration loginWindow = Duration.ofSeconds(30);
    /** How long login is blocked after too many failures. */
    private Duration loginLockout = Duration.ofMinutes(1);
    /** After a failed login, a CAPTCHA is required for this long. */
    private Duration captchaRequiredFor = Duration.ofMinutes(15);

    public int getLoginMaxAttempts() { return loginMaxAttempts; }
    public void setLoginMaxAttempts(int loginMaxAttempts) { this.loginMaxAttempts = loginMaxAttempts; }
    public int getLoginMaxAttemptsPerIp() { return loginMaxAttemptsPerIp; }
    public void setLoginMaxAttemptsPerIp(int loginMaxAttemptsPerIp) { this.loginMaxAttemptsPerIp = loginMaxAttemptsPerIp; }
    public Duration getLoginWindow() { return loginWindow; }
    public void setLoginWindow(Duration loginWindow) { this.loginWindow = loginWindow; }
    public Duration getLoginLockout() { return loginLockout; }
    public void setLoginLockout(Duration loginLockout) { this.loginLockout = loginLockout; }
    public Duration getCaptchaRequiredFor() { return captchaRequiredFor; }
    public void setCaptchaRequiredFor(Duration captchaRequiredFor) { this.captchaRequiredFor = captchaRequiredFor; }

    /** Origins allowed to call the API with credentials (local dev). */
    private List<String> corsAllowedOrigins = List.of();

    public String getJwtSecret() { return jwtSecret; }
    public void setJwtSecret(String jwtSecret) { this.jwtSecret = jwtSecret; }
    public Duration getAccessTokenTtl() { return accessTokenTtl; }
    public void setAccessTokenTtl(Duration accessTokenTtl) { this.accessTokenTtl = accessTokenTtl; }
    public Duration getRefreshTokenTtl() { return refreshTokenTtl; }
    public void setRefreshTokenTtl(Duration refreshTokenTtl) { this.refreshTokenTtl = refreshTokenTtl; }
    public String getRefreshCookieName() { return refreshCookieName; }
    public void setRefreshCookieName(String refreshCookieName) { this.refreshCookieName = refreshCookieName; }
    public String getRefreshCookiePath() { return refreshCookiePath; }
    public void setRefreshCookiePath(String refreshCookiePath) { this.refreshCookiePath = refreshCookiePath; }
    public boolean isCookieSecure() { return cookieSecure; }
    public void setCookieSecure(boolean cookieSecure) { this.cookieSecure = cookieSecure; }
    public String getAdminEmail() { return adminEmail; }
    public void setAdminEmail(String adminEmail) { this.adminEmail = adminEmail; }
    public String getAdminPassword() { return adminPassword; }
    public void setAdminPassword(String adminPassword) { this.adminPassword = adminPassword; }
    public String getAdminName() { return adminName; }
    public void setAdminName(String adminName) { this.adminName = adminName; }
    public List<String> getCorsAllowedOrigins() { return corsAllowedOrigins; }
    public void setCorsAllowedOrigins(List<String> corsAllowedOrigins) { this.corsAllowedOrigins = corsAllowedOrigins; }
}
