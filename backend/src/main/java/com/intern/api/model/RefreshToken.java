package com.intern.api.model;

import jakarta.persistence.*;
import java.time.Instant;

/**
 * Server-side record of an issued refresh token.
 * Only the SHA-256 hash of the token is stored, never the token itself.
 */
@Entity
@Table(name = "refresh_tokens", indexes = {
        // revoke-all-for-account (logout everywhere / token reuse)
        @Index(name = "idx_refresh_tokens_account", columnList = "account_id"),
        // hourly cleanup of expired tokens
        @Index(name = "idx_refresh_tokens_expires", columnList = "expires_at")
})
public class RefreshToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "token_hash", nullable = false, unique = true, length = 64)
    private String tokenHash;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "account_id", nullable = false)
    private Account account;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(nullable = false)
    private boolean revoked = false;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @PrePersist
    protected void onCreate() {
        this.createdAt = Instant.now();
    }

    public RefreshToken() {}

    public RefreshToken(String tokenHash, Account account, Instant expiresAt) {
        this.tokenHash = tokenHash;
        this.account = account;
        this.expiresAt = expiresAt;
    }

    public Long getId() { return id; }
    public String getTokenHash() { return tokenHash; }
    public Account getAccount() { return account; }
    public Instant getExpiresAt() { return expiresAt; }
    public boolean isRevoked() { return revoked; }
    public void setRevoked(boolean revoked) { this.revoked = revoked; }
    public Instant getCreatedAt() { return createdAt; }

    public boolean isExpired() {
        return Instant.now().isAfter(expiresAt);
    }
}
