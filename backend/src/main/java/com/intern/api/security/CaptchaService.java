package com.intern.api.security;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Self-hosted image CAPTCHA. The answer stays on the server; the browser
 * only gets an id + a distorted PNG. Each CAPTCHA can be used once.
 */
@Service
public class CaptchaService {

    /** No look-alike characters (0/O, 1/I/L). */
    private static final String CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    private static final int LENGTH = 5;
    private static final int WIDTH = 170;
    private static final int HEIGHT = 56;
    private static final Duration TTL = Duration.ofMinutes(3);
    private static final int MAX_STORED = 10_000;

    private record Challenge(String answer, Instant expiresAt) {}

    public record CaptchaImage(String captchaId, String image) {}

    private final SecureRandom random = new SecureRandom();
    private final Map<String, Challenge> challenges = new ConcurrentHashMap<>();

    public CaptchaImage create() {
        if (challenges.size() >= MAX_STORED) {
            purgeExpired();
            if (challenges.size() >= MAX_STORED) {
                challenges.clear();
            }
        }
        StringBuilder sb = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) {
            sb.append(CHARS.charAt(random.nextInt(CHARS.length())));
        }
        String answer = sb.toString();
        String id = UUID.randomUUID().toString();
        challenges.put(id, new Challenge(answer, Instant.now().plus(TTL)));
        return new CaptchaImage(id, "data:image/png;base64," + render(answer));
    }

    /** One-time check: the CAPTCHA is consumed whether the answer is right or wrong. */
    public boolean verify(String captchaId, String answer) {
        if (captchaId == null || answer == null) return false;
        Challenge c = challenges.remove(captchaId);
        if (c == null || Instant.now().isAfter(c.expiresAt())) return false;
        return c.answer().equalsIgnoreCase(answer.trim());
    }

    /** For automated tests only: read the answer without consuming it. */
    public String peekAnswer(String captchaId) {
        Challenge c = challenges.get(captchaId);
        return c == null ? null : c.answer();
    }

    @Scheduled(fixedDelayString = "PT1M", initialDelayString = "PT1M")
    public void purgeExpired() {
        Instant now = Instant.now();
        challenges.entrySet().removeIf(e -> now.isAfter(e.getValue().expiresAt()));
    }

    private String render(String text) {
        BufferedImage img = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
            g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
            g.setColor(new Color(242, 242, 242));
            g.fillRect(0, 0, WIDTH, HEIGHT);

            // background noise lines
            for (int i = 0; i < 8; i++) {
                g.setColor(randomColor(150, 210));
                g.setStroke(new BasicStroke(1f + random.nextFloat()));
                g.drawLine(random.nextInt(WIDTH), random.nextInt(HEIGHT), random.nextInt(WIDTH), random.nextInt(HEIGHT));
            }

            // characters: random size, rotation and vertical offset
            int x = 14;
            for (char ch : text.toCharArray()) {
                g.setFont(new Font(Font.SANS_SERIF, Font.BOLD, 26 + random.nextInt(8)));
                g.setColor(randomColor(20, 110));
                AffineTransform old = g.getTransform();
                int y = 36 + random.nextInt(10) - 5;
                g.rotate(Math.toRadians(random.nextInt(50) - 25), x, y);
                g.drawString(String.valueOf(ch), x, y);
                g.setTransform(old);
                x += 28 + random.nextInt(4);
            }

            // foreground noise: curve-ish line + dots
            g.setColor(randomColor(40, 120));
            g.setStroke(new BasicStroke(2f));
            int prevX = 0, prevY = HEIGHT / 2 + random.nextInt(10) - 5;
            for (int px = 10; px <= WIDTH; px += 10) {
                int py = HEIGHT / 2 + (int) (Math.sin(px / 18.0 + random.nextDouble()) * 9);
                g.drawLine(prevX, prevY, px, py);
                prevX = px;
                prevY = py;
            }
            for (int i = 0; i < 120; i++) {
                g.setColor(randomColor(80, 200));
                g.fillRect(random.nextInt(WIDTH), random.nextInt(HEIGHT), 2, 2);
            }
        } finally {
            g.dispose();
        }

        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            ImageIO.write(img, "png", out);
            return Base64.getEncoder().encodeToString(out.toByteArray());
        } catch (IOException e) {
            throw new IllegalStateException("Could not render CAPTCHA", e);
        }
    }

    private Color randomColor(int min, int max) {
        int r = min + random.nextInt(max - min);
        int g = min + random.nextInt(max - min);
        int b = min + random.nextInt(max - min);
        return new Color(r, g, b);
    }
}
