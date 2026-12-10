package com.intern.api.security;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Brute-force protection for login (in memory):
 *  - more than N failed attempts inside the time window -> temporary lockout
 *  - after any failed attempt a CAPTCHA is required for a while
 * Tracked per email AND per client IP.
 */
@Service
public class LoginProtectionService {

    private static final class Entry {
        final Deque<Instant> failures = new ArrayDeque<>();
        Instant lockedUntil;
        Instant lastFailure;
    }

    private final Map<String, Entry> entries = new ConcurrentHashMap<>();
    private final SecurityProperties props;

    public LoginProtectionService(SecurityProperties props) {
        this.props = props;
    }

    /** Seconds until login is allowed again (0 = not locked). */
    public long lockedSecondsRemaining(String email, String ip) {
        Instant now = Instant.now();
        return Math.max(remaining(entries.get(emailKey(email)), now), remaining(entries.get(ipKey(ip)), now));
    }

    public boolean isCaptchaRequired(String email, String ip) {
        Instant since = Instant.now().minus(props.getCaptchaRequiredFor());
        return failedSince(entries.get(emailKey(email)), since) || failedSince(entries.get(ipKey(ip)), since);
    }

    /** Records a failed attempt; may start a lockout. */
    public void recordFailure(String email, String ip) {
        Instant now = Instant.now();
        record(emailKey(email), props.getLoginMaxAttempts(), now);
        record(ipKey(ip), props.getLoginMaxAttemptsPerIp(), now);
    }

    /** Successful login clears the email's history (not the IP's, so an attacker can't reset it). */
    public void recordSuccess(String email) {
        entries.remove(emailKey(email));
    }

    /** Test helper / admin reset. */
    public void clearAll() {
        entries.clear();
    }

    @Scheduled(fixedDelayString = "PT5M", initialDelayString = "PT5M")
    public void purgeStale() {
        Instant cutoff = Instant.now().minus(props.getCaptchaRequiredFor());
        entries.entrySet().removeIf(e -> {
            synchronized (e.getValue()) {
                Entry en = e.getValue();
                boolean locked = en.lockedUntil != null && en.lockedUntil.isAfter(Instant.now());
                return !locked && (en.lastFailure == null || en.lastFailure.isBefore(cutoff));
            }
        });
    }

    private void record(String key, int maxAttempts, Instant now) {
        Entry e = entries.computeIfAbsent(key, k -> new Entry());
        synchronized (e) {
            Instant windowStart = now.minus(props.getLoginWindow());
            while (!e.failures.isEmpty() && e.failures.peekFirst().isBefore(windowStart)) {
                e.failures.pollFirst();
            }
            e.failures.addLast(now);
            e.lastFailure = now;
            if (e.failures.size() >= maxAttempts) {
                e.lockedUntil = now.plus(props.getLoginLockout());
                e.failures.clear();
            }
        }
    }

    private static long remaining(Entry e, Instant now) {
        if (e == null) return 0;
        synchronized (e) {
            if (e.lockedUntil == null || !e.lockedUntil.isAfter(now)) return 0;
            long ms = Duration.between(now, e.lockedUntil).toMillis();
            return Math.max(1, (ms + 999) / 1000);
        }
    }

    private static boolean failedSince(Entry e, Instant since) {
        if (e == null) return false;
        synchronized (e) {
            return e.lastFailure != null && e.lastFailure.isAfter(since);
        }
    }

    private static String emailKey(String email) {
        return "email:" + (email == null ? "" : email.trim().toLowerCase());
    }

    private static String ipKey(String ip) {
        return "ip:" + (ip == null ? "unknown" : ip);
    }
}
