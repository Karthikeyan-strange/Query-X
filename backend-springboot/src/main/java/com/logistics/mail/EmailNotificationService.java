package com.logistics.mail;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@Service
public class EmailNotificationService {

    private static final Logger log = LoggerFactory.getLogger(EmailNotificationService.class);

    private final Optional<JavaMailSender> mailSender;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    @Value("${spring.mail.username:}")
    private String fromEmail;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    @Value("${app.mail.brevo-api-key:}")
    private String brevoApiKey;

    @Value("${app.mail.resend-api-key:}")
    private String resendApiKey;

    public EmailNotificationService(Optional<JavaMailSender> mailSender, ObjectMapper objectMapper) {
        this.mailSender = mailSender;
        this.objectMapper = objectMapper;
    }

    public record MailResult(boolean sent, String status, String message) {}

    public MailResult sendComplaintReply(String toEmail, String subject, String body) {
        if (!StringUtils.hasText(toEmail)) {
            return new MailResult(false, "SKIPPED_NO_RECIPIENT", "Customer email address is missing.");
        }

        String recipient = toEmail.trim();
        String senderAddr = StringUtils.hasText(fromEmail) ? fromEmail.trim() : "noreply@queryx.in";

        // 1. Prefer HTTPS Email API (port 443 - works on Render Free Tier where SMTP 587/465 is blocked)
        if (StringUtils.hasText(brevoApiKey)) {
            MailResult brevoResult = sendViaBrevo(senderAddr, recipient, subject, body);
            if (!brevoResult.sent()) {
                log.warn("Brevo HTTPS send failed: {}", brevoResult.message());
            }
            return brevoResult;
        }

        if (StringUtils.hasText(resendApiKey)) {
            MailResult resendResult = sendViaResend(senderAddr, recipient, subject, body);
            if (!resendResult.sent()) {
                log.warn("Resend HTTPS send failed: {}", resendResult.message());
            }
            return resendResult;
        }

        // 2. Fallback to Gmail SMTP (works locally & on hosts with outbound 587 open)
        if (mailSender.isEmpty() || !StringUtils.hasText(fromEmail) || !StringUtils.hasText(mailPassword)) {
            log.info("Skipping email send to {} because SMTP/HTTPS mail credentials are not configured.", recipient);
            return new MailResult(false, "SKIPPED_NO_CREDENTIALS",
                    "Configure BREVO_API_KEY (for Render) or MAIL_USERNAME & MAIL_PASSWORD (for local SMTP).");
        }

        try {
            JavaMailSender sender = mailSender.get();
            if (sender instanceof JavaMailSenderImpl impl) {
                impl.setUsername(fromEmail.trim());
                impl.setPassword(mailPassword.replaceAll("\\s+", ""));
            }
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromEmail.trim());
            msg.setTo(recipient);
            msg.setSubject(subject);
            msg.setText(body);
            sender.send(msg);
            log.info("Email sent via SMTP to {}", recipient);
            return new MailResult(true, "SENT", "Email delivered to " + recipient);
        } catch (Exception ex) {
            log.warn("Failed to send SMTP email to {}: {}", recipient, ex.getMessage());
            return new MailResult(false, "FAILED", "SMTP delivery failed: " + ex.getMessage());
        }
    }

    private MailResult sendViaBrevo(String from, String to, String subject, String body) {
        try {
            Map<String, Object> payload = Map.of(
                    "sender", Map.of("name", "QueryX Logistics Support", "email", from),
                    "to", List.of(Map.of("email", to)),
                    "subject", subject,
                    "textContent", body
            );
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.brevo.com/v3/smtp/email"))
                    .timeout(Duration.ofSeconds(12))
                    .header("accept", "application/json")
                    .header("content-type", "application/json")
                    .header("api-key", brevoApiKey.trim())
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                log.info("Email sent via Brevo HTTPS API to {}", to);
                return new MailResult(true, "SENT", "Email delivered to " + to);
            }
            return new MailResult(false, "FAILED", "Brevo API HTTP " + response.statusCode() + ": " + response.body());
        } catch (Exception ex) {
            return new MailResult(false, "FAILED", "Brevo HTTPS error: " + ex.getMessage());
        }
    }

    private MailResult sendViaResend(String from, String to, String subject, String body) {
        try {
            Map<String, Object> payload = Map.of(
                    "from", "QueryX Support <" + from + ">",
                    "to", List.of(to),
                    "subject", subject,
                    "text", body
            );
            String json = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.resend.com/emails"))
                    .timeout(Duration.ofSeconds(12))
                    .header("Authorization", "Bearer " + resendApiKey.trim())
                    .header("content-type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                log.info("Email sent via Resend HTTPS API to {}", to);
                return new MailResult(true, "SENT", "Email delivered to " + to);
            }
            return new MailResult(false, "FAILED", "Resend API HTTP " + response.statusCode() + ": " + response.body());
        } catch (Exception ex) {
            return new MailResult(false, "FAILED", "Resend HTTPS error: " + ex.getMessage());
        }
    }
}
