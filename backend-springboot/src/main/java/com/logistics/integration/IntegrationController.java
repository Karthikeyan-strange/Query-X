package com.logistics.integration;

import com.logistics.complaint.dto.ComplaintResponseDto;
import com.logistics.integration.dto.PartnerStatusDto;
import com.logistics.integration.dto.WebhookComplaintRequest;
import com.logistics.integration.dto.WebhookOrderRequest;
import com.logistics.order.dto.OrderResponseDto;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * REST Controller for external delivery app integrations.
 * Supports Connect/Disconnect permissions, fetching orders from connected apps,
 * and X-API-Key secured inbound webhooks.
 */
@RestController
@RequestMapping("/api/integrations")
public class IntegrationController {

    private final IntegrationService integrationService;

    public IntegrationController(IntegrationService integrationService) {
        this.integrationService = integrationService;
    }

    @PostMapping("/webhooks/orders")
    public ResponseEntity<Object> receiveOrderWebhook(
            @RequestHeader(value = "X-API-Key", required = false) String apiKey,
            @Valid @RequestBody WebhookOrderRequest request) {
        if (!integrationService.isValidApiKey(apiKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized", "message", "Invalid or missing X-API-Key header"));
        }
        if (!integrationService.isPartnerConnectedByName(request.getPartnerName())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Partner Disconnected", "message", request.getPartnerName() + " permission is disconnected. Reconnect it in Integrations to accept order syncs."));
        }
        OrderResponseDto order = integrationService.ingestOrder(request);
        return ResponseEntity.ok(Map.of(
                "status", "INGESTED",
                "partner", request.getPartnerName(),
                "order", order
        ));
    }

    @PostMapping("/webhooks/complaints")
    public ResponseEntity<Object> receiveComplaintWebhook(
            @RequestHeader(value = "X-API-Key", required = false) String apiKey,
            @Valid @RequestBody WebhookComplaintRequest request) {
        if (!integrationService.isValidApiKey(apiKey)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Unauthorized", "message", "Invalid or missing X-API-Key header"));
        }
        if (!integrationService.isPartnerConnectedByName(request.getPartnerName())) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Partner Disconnected", "message", request.getPartnerName() + " permission is disconnected. Reconnect it in Integrations to accept complaints."));
        }
        ComplaintResponseDto complaint = integrationService.ingestComplaint(request);
        return ResponseEntity.ok(Map.of(
                "status", "INGESTED",
                "partner", request.getPartnerName(),
                "complaint", complaint
        ));
    }

    @PatchMapping("/partners/{partnerId}/connection")
    public ResponseEntity<PartnerStatusDto> setPartnerConnection(
            @PathVariable String partnerId,
            @RequestParam boolean connected) {
        return ResponseEntity.ok(integrationService.setPartnerConnection(partnerId, connected));
    }

    @GetMapping("/partners/{partnerId}/orders")
    public ResponseEntity<Object> fetchPartnerOrders(@PathVariable String partnerId) {
        if (!integrationService.isPartnerConnectedById(partnerId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Partner Disconnected", "message", "Permission denied: this delivery app is disconnected. Click Connect first to fetch its orders."));
        }
        return ResponseEntity.ok(Map.of(
                "partnerId", partnerId,
                "partnerName", integrationService.resolvePartnerDisplayName(partnerId),
                "orders", integrationService.getExternalPartnerOrders(partnerId)
        ));
    }

    @PostMapping("/partners/{partnerId}/import-order")
    public ResponseEntity<Object> importPartnerOrder(
            @PathVariable String partnerId,
            @RequestParam String orderNumber) {
        if (!integrationService.isPartnerConnectedById(partnerId)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("error", "Partner Disconnected", "message", "Cannot import order while delivery app is disconnected."));
        }
        OrderResponseDto order = integrationService.importExternalOrder(partnerId, orderNumber);
        return ResponseEntity.ok(Map.of(
                "status", "IMPORTED",
                "partnerName", integrationService.resolvePartnerDisplayName(partnerId),
                "order", order
        ));
    }

    @GetMapping("/overview")
    public ResponseEntity<Map<String, Object>> getIntegrationOverview() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("apiKey", integrationService.getPartnerApiKey());
        body.put("orderWebhookPath", "/api/integrations/webhooks/orders");
        body.put("complaintWebhookPath", "/api/integrations/webhooks/complaints");
        body.put("partners", integrationService.getPartners());
        body.put("recentLogs", integrationService.getRecentLogs());
        return ResponseEntity.ok(body);
    }
}
