package com.intern.api.exception;

/** Login / refresh failure. Mapped to 401 Unauthorized. */
public class AuthException extends RuntimeException {

    public AuthException(String message) {
        super(message);
    }
}
