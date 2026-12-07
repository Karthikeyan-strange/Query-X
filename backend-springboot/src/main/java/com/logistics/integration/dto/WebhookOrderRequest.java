package com.logistics.integration.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class WebhookOrderRequest {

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
}
