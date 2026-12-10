package com.intern.api.dto;

import com.intern.api.model.Account;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Request / response bodies for /api/auth endpoints. */
public final class AuthDtos {

    private AuthDtos() {}

    public record LoginRequest(
            @NotBlank(message = "Email is required") @Email(message = "Email must be valid") String email,
            @NotBlank(message = "Password is required") String password,
            /* Only needed after a failed attempt (see captchaRequired in the 401 response) */
            String captchaId,
            String captchaAnswer) {

        public LoginRequest(String email, String password) {
            this(email, password, null, null);
        }
    }

    public record SignupRequest(
            @NotBlank(message = "Name is required") @Size(max = 100, message = "Name must not exceed 100 characters") String name,
            @NotBlank(message = "Email is required") @Email(message = "Email must be valid")
            @Size(max = 150, message = "Email must not exceed 150 characters") String email,
            @NotBlank(message = "Password is required")
            @Size(min = 6, max = 72, message = "Password must be 6 to 72 characters") String password) {}

    public record AccountInfo(String name, String email, String role) {
        public static AccountInfo from(Account a) {
            return new AccountInfo(a.getName(), a.getEmail(), a.getRole().name());
        }
    }

    /** The refresh token is NOT in the body; it is sent as an HttpOnly cookie. */
    public record AuthResponse(String accessToken, String tokenType, long expiresIn, AccountInfo account) {}

    /** Internal result: response body + raw refresh token to put in the cookie. */
    public record IssuedTokens(AuthResponse response, String refreshToken) {}
}
