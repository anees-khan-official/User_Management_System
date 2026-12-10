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
        if (accounts.existsByEmail(normalized)) {
            return;
        }
        accounts.save(new Account(props.getAdminName(), normalized, passwordEncoder.encode(password), Role.ADMIN));
        log.info("Admin account created for {}", normalized);
    }
}
