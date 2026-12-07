package com.logistics.integration.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class WebhookComplaintRequest {

    private String partnerName = "Custom Delivery App";

    @NotBlank(message = "Order number is required")
    private String orderNumber;

    @NotBlank(message = "Customer email is required")
    @Email(message = "Valid customer email is required")
    private String customerEmail;

    private String customerName;
    private String customerPhone;
    private String deliveryAddress = "Regional Hub Delivery Address";
    private String deliveryCity = "Chennai";
    private String deliveryState = "Tamil Nadu";
    private String orderStatus = "SHIPPED";

    @NotBlank(message = "Complaint subject is required")
    private String emailSubject;

    @NotBlank(message = "Complaint description is required")
    private String emailBody;

    private String complaintType = "DELAYED_DELIVERY";
    private String urgency = "HIGH";
}
