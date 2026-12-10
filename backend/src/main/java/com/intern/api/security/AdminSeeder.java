package com.intern.api.security;

import com.intern.api.model.Account;
import com.intern.api.model.Role;
import com.intern.api.repository.AccountRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Creates the admin account from ADMIN_EMAIL / ADMIN_PASSWORD on startup,
 * only if no account with that email exists yet.
 */
@Component
public class AdminSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(AdminSeeder.class);

    private final AccountRepository accounts;
    private final PasswordEncoder passwordEncoder;
    private final SecurityProperties props;

    public AdminSeeder(AccountRepository accounts, PasswordEncoder passwordEncoder, SecurityProperties props) {
        this.accounts = accounts;
        this.passwordEncoder = passwordEncoder;
        this.props = props;
    }

    @Override
    public void run(ApplicationArguments args) {
        String email = props.getAdminEmail();
        String password = props.getAdminPassword();
        if (email == null || email.isBlank() || password == null || password.isBlank()) {
            log.warn("ADMIN_EMAIL / ADMIN_PASSWORD not set: no admin account was created");
            return;
        }
        String normalized = email.trim().toLowerCase();
        String cleanPassword = password.strip();

        var existing = accounts.findByEmail(normalized);
        if (existing.isEmpty()) {
            accounts.save(new Account(props.getAdminName(), normalized, passwordEncoder.encode(cleanPassword), Role.ADMIN));
            log.info("Admin account created for {}", normalized);
            return;
        }

        // Keep the admin in sync with the environment: if ADMIN_PASSWORD was
        // changed (or the account lost its role), update it on startup.
        Account admin = existing.get();
        boolean changed = false;
        if (!passwordEncoder.matches(cleanPassword, admin.getPasswordHash())) {
            admin.setPasswordHash(passwordEncoder.encode(cleanPassword));
            changed = true;
        }
        if (admin.getRole() != Role.ADMIN) {
            admin.setRole(Role.ADMIN);
            changed = true;
        }
        if (changed) {
            accounts.save(admin);
            log.info("Admin account updated from environment for {}", normalized);
        } else {
            log.info("Admin account OK for {}", normalized);
        }
    }
}
