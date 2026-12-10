package com.intern.api.exception;

/** Failed login (401). Tells the client whether a CAPTCHA is now required. */
public class LoginFailedException extends AuthException {

    private final boolean captchaRequired;

    public LoginFailedException(String message, boolean captchaRequired) {
        super(message);
        this.captchaRequired = captchaRequired;
    }

    public boolean isCaptchaRequired() {
        return captchaRequired;
    }
}
