package com.logistics.mail;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Optional;

@Service
public class EmailNotificationService {

    private static final Logger log = LoggerFactory.getLogger(EmailNotificationService.class);

    private final Optional<JavaMailSender> mailSender;

    @Value("${spring.mail.username:}")
    private String fromEmail;

    @Value("${spring.mail.password:}")
    private String mailPassword;

    public EmailNotificationService(Optional<JavaMailSender> mailSender) {
        this.mailSender = mailSender;
    }

    public record MailResult(boolean sent, String status, String message) {}

    public MailResult sendComplaintReply(String toEmail, String subject, String body) {
        if (!StringUtils.hasText(toEmail)) {
            return new MailResult(false, "SKIPPED_NO_RECIPIENT", "Customer email address is missing.");
        }
        if (mailSender.isEmpty() || !StringUtils.hasText(fromEmail) || !StringUtils.hasText(mailPassword)) {
            log.info("Skipping SMTP send to {} because MAIL_USERNAME/MAIL_PASSWORD are not configured.", toEmail);
            return new MailResult(false, "SKIPPED_NO_CREDENTIALS",
                    "Configure MAIL_USERNAME & MAIL_PASSWORD (Gmail App Password) to deliver emails.");
        }

        try {
            JavaMailSender sender = mailSender.get();
            if (sender instanceof JavaMailSenderImpl impl) {
                impl.setUsername(fromEmail.trim());
                impl.setPassword(mailPassword.replaceAll("\\s+", ""));
            }
            SimpleMailMessage msg = new SimpleMailMessage();
            msg.setFrom(fromEmail.trim());
            msg.setTo(toEmail.trim());
            msg.setSubject(subject);
            msg.setText(body);
            sender.send(msg);
            log.info("Complaint reply email sent successfully to {}", toEmail);
            return new MailResult(true, "SENT", "Email delivered to " + toEmail.trim());
        } catch (Exception ex) {
            log.warn("Failed to send email to {}: {}", toEmail, ex.getMessage());
            return new MailResult(false, "FAILED", "SMTP delivery failed: " + ex.getMessage());
        }
    }
}
