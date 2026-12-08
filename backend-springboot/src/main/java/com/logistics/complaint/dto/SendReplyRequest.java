package com.logistics.complaint.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class SendReplyRequest {

    @NotBlank(message = "Email subject is required")
    private String subject;

    @NotBlank(message = "Email body is required")
    private String body;

    private String agentName;
}
