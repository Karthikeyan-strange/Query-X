package com.logistics.integration.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.OffsetDateTime;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class WebhookEventLogDto {
    private String eventId;
    private String partnerName;
    private String eventType;
    private String orderNumber;
    private String customerEmail;
    private String deliveryCity;
    private String status;
    private OffsetDateTime receivedAt;
}
