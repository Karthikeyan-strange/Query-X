package com.logistics.integration;

import com.logistics.complaint.Complaint;
import com.logistics.complaint.ComplaintRepository;
import com.logistics.complaint.dto.ComplaintResponseDto;
import com.logistics.customer.Customer;
import com.logistics.customer.CustomerRepository;
import com.logistics.integration.dto.PartnerStatusDto;
import com.logistics.integration.dto.WebhookComplaintRequest;
import com.logistics.integration.dto.WebhookEventLogDto;
import com.logistics.integration.dto.WebhookOrderRequest;
import com.logistics.order.Order;
import com.logistics.order.OrderRepository;
import com.logistics.order.dto.OrderResponseDto;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Handles inbound webhook ingestion and outbound order pulls from external delivery apps
 * (Shiprocket, Delhivery, Custom Storefront), enforcing per-partner connect/disconnect permissions.
 */
@Service
public class IntegrationService {

    private final CustomerRepository customerRepository;
    private final OrderRepository orderRepository;
    private final ComplaintRepository complaintRepository;

    @Value("${app.integration.api-key:qx_live_partner_9f8a7b6c5d4e}")
    private String partnerApiKey;

    private final List<WebhookEventLogDto> recentLogs = new CopyOnWriteArrayList<>();
    private final Map<String, Integer> partnerCounts = new ConcurrentHashMap<>();
    private final Map<String, OffsetDateTime> partnerLastSync = new ConcurrentHashMap<>();
    private final Map<String, Boolean> partnerConnected = new ConcurrentHashMap<>();

    public IntegrationService(
            CustomerRepository customerRepository,
            OrderRepository orderRepository,
            ComplaintRepository complaintRepository) {
        this.customerRepository = customerRepository;
        this.orderRepository = orderRepository;
        this.complaintRepository = complaintRepository;
        partnerCounts.put("Shiprocket Logistics", 0);
        partnerCounts.put("Delhivery Express", 0);
        partnerCounts.put("Custom Delivery App", 0);
        partnerConnected.put("shiprocket", true);
        partnerConnected.put("delhivery", true);
        partnerConnected.put("custom-app", true);
    }

    public boolean isValidApiKey(String providedKey) {
        if (!StringUtils.hasText(providedKey) || !StringUtils.hasText(partnerApiKey)) {
            return false;
        }
        return MessageDigest.isEqual(
                providedKey.trim().getBytes(StandardCharsets.UTF_8),
                partnerApiKey.trim().getBytes(StandardCharsets.UTF_8)
        );
    }

    public String getPartnerApiKey() {
        return partnerApiKey;
    }

    public String resolvePartnerId(String partnerNameOrId) {
        if (!StringUtils.hasText(partnerNameOrId)) return "custom-app";
        String lower = partnerNameOrId.trim().toLowerCase();
        if (lower.contains("shiprocket")) return "shiprocket";
        if (lower.contains("delhivery")) return "delhivery";
        return "custom-app";
    }

    public String resolvePartnerDisplayName(String partnerId) {
        return switch (partnerId) {
            case "shiprocket" -> "Shiprocket Logistics";
            case "delhivery" -> "Delhivery Express";
            default -> "Custom Delivery App";
        };
    }

    public boolean isPartnerConnectedById(String partnerId) {
        return partnerConnected.getOrDefault(partnerId, true);
    }

    public boolean isPartnerConnectedByName(String partnerName) {
        return isPartnerConnectedById(resolvePartnerId(partnerName));
    }

    public PartnerStatusDto setPartnerConnection(String partnerId, boolean connected) {
        String normalizedId = resolvePartnerId(partnerId);
        partnerConnected.put(normalizedId, connected);
        String name = resolvePartnerDisplayName(normalizedId);
        recordEvent(name, connected ? "PARTNER_CONNECTED" : "PARTNER_DISCONNECTED", "-", "-", "-", connected ? "CONNECTED" : "DISCONNECTED");
        return getPartners().stream()
                .filter(p -> p.getId().equals(normalizedId))
                .findFirst()
                .orElseThrow();
    }

    public List<Map<String, String>> getExternalPartnerOrders(String partnerId) {
        String normalizedId = resolvePartnerId(partnerId);
        return switch (normalizedId) {
            case "shiprocket" -> List.of(
                    Map.of(
                            "orderNumber", "SHP-44102",
                            "customerName", "Ananya Krishnan",
                            "customerEmail", "ananya.k@example.in",
                            "deliveryAddress", "42, Race Course Road",
                            "deliveryCity", "Coimbatore",
                            "deliveryState", "Tamil Nadu",
                            "orderStatus", "SHIPPED"
                    ),
                    Map.of(
                            "orderNumber", "SHP-44109",
                            "customerName", "Vikramaditya Rao",
                            "customerEmail", "vikram.rao@example.in",
                            "deliveryAddress", "18, Besant Nagar 2nd Ave",
                            "deliveryCity", "Chennai",
                            "deliveryState", "Tamil Nadu",
                            "orderStatus", "SHIPPED"
                    )
            );
            case "delhivery" -> List.of(
                    Map.of(
                            "orderNumber", "DLV-99201",
                            "customerName", "Deepak Natarajan",
                            "customerEmail", "deepak.n@example.in",
                            "deliveryAddress", "9, KK Nagar East",
                            "deliveryCity", "Madurai",
                            "deliveryState", "Tamil Nadu",
                            "orderStatus", "SHIPPED"
                    ),
                    Map.of(
                            "orderNumber", "DLV-99205",
                            "customerName", "Swathi Sundaram",
                            "customerEmail", "swathi.s@example.in",
                            "deliveryAddress", "77, Five Roads",
                            "deliveryCity", "Salem",
                            "deliveryState", "Tamil Nadu",
                            "orderStatus", "DELIVERED"
                    )
            );
            default -> List.of(
                    Map.of(
                            "orderNumber", "CST-30112",
                            "customerName", "Harishankar P.",
                            "customerEmail", "harishankar@example.in",
                            "deliveryAddress", "14, Thillai Nagar",
                            "deliveryCity", "Tiruchirappalli",
                            "deliveryState", "Tamil Nadu",
                            "orderStatus", "SHIPPED"
                    ),
                    Map.of(
                            "orderNumber", "CST-30118",
                            "customerName", "Nandini Balasubramanian",
                            "customerEmail", "nandini.b@example.in",
                            "deliveryAddress", "55, Perundurai Road",
                            "deliveryCity", "Erode",
                            "deliveryState", "Tamil Nadu",
                            "orderStatus", "PROCESSING"
                    )
            );
        };
    }

    @Transactional
    public OrderResponseDto importExternalOrder(String partnerId, String orderNumber) {
        String normalizedId = resolvePartnerId(partnerId);
        String partnerName = resolvePartnerDisplayName(normalizedId);
        Map<String, String> target = getExternalPartnerOrders(normalizedId).stream()
                .filter(o -> o.get("orderNumber").equalsIgnoreCase(orderNumber.trim()))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Order not found in " + partnerName + " feed: " + orderNumber));

        WebhookComplaintRequest req = new WebhookComplaintRequest();
        req.setPartnerName(partnerName);
        req.setOrderNumber(target.get("orderNumber"));
        req.setCustomerName(target.get("customerName"));
        req.setCustomerEmail(target.get("customerEmail"));
        req.setDeliveryAddress(target.get("deliveryAddress"));
        req.setDeliveryCity(target.get("deliveryCity"));
        req.setDeliveryState(target.get("deliveryState"));
        req.setOrderStatus(target.get("orderStatus"));
        req.setEmailSubject("Delivery Investigation · " + target.get("orderNumber") + " (" + partnerName + ")");
        req.setEmailBody("Order " + target.get("orderNumber") + " imported from " + partnerName
                + " for " + target.get("customerName") + " at " + target.get("deliveryAddress")
                + ", " + target.get("deliveryCity") + " (" + target.get("orderStatus") + "). Ready for agent review.");
        req.setComplaintType("DELAYED_DELIVERY");
        req.setUrgency("HIGH");

        ingestComplaint(req);
        return orderRepository.findByOrderNumber(target.get("orderNumber"))
                .map(OrderResponseDto::fromEntity)
                .orElseThrow();
    }

    private String normalizeOrderStatus(String raw) {
        if (!StringUtils.hasText(raw)) return "SHIPPED";
        String upper = raw.trim().toUpperCase();
        return switch (upper) {
            case "PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED" -> upper;
            case "IN_TRANSIT", "DELAYED", "OUT_FOR_DELIVERY", "DISPATCHED" -> "SHIPPED";
            default -> "SHIPPED";
        };
    }

    @Transactional
    public OrderResponseDto ingestOrder(WebhookOrderRequest req) {
        return ingestOrderWithEvent(req, "ORDER_SYNC");
    }

    @Transactional
    protected OrderResponseDto ingestOrderWithEvent(WebhookOrderRequest req, String eventType) {
        String email = req.getCustomerEmail().trim().toLowerCase();
        String fallbackName = email.contains("@") ? email.substring(0, email.indexOf('@')) : "Customer";
        String customerName = StringUtils.hasText(req.getCustomerName()) ? req.getCustomerName().trim() : fallbackName;

        Customer customer = customerRepository.findByEmailIgnoreCase(email)
                .map(existing -> {
                    if (StringUtils.hasText(req.getCustomerName())) {
                        existing.setName(req.getCustomerName().trim());
                    }
                    if (StringUtils.hasText(req.getCustomerPhone())) {
                        existing.setPhone(req.getCustomerPhone().trim());
                    }
                    return customerRepository.save(existing);
                })
                .orElseGet(() -> customerRepository.save(Customer.builder()
                        .name(customerName)
                        .email(email)
                        .phone(req.getCustomerPhone())
                        .build()));

        String orderNum = req.getOrderNumber().trim();
        String normalizedStatus = normalizeOrderStatus(req.getOrderStatus());
        String city = StringUtils.hasText(req.getDeliveryCity()) ? req.getDeliveryCity().trim() : "Chennai";
        String state = StringUtils.hasText(req.getDeliveryState()) ? req.getDeliveryState().trim() : "Tamil Nadu";
        String address = StringUtils.hasText(req.getDeliveryAddress()) ? req.getDeliveryAddress().trim() : city + " Hub";

        Order order = orderRepository.findByOrderNumber(orderNum)
                .map(existing -> {
                    existing.setCustomer(customer);
                    existing.setDeliveryAddress(address);
                    existing.setDeliveryCity(city);
                    existing.setDeliveryState(state);
                    existing.setOrderStatus(normalizedStatus);
                    return orderRepository.save(existing);
                })
                .orElseGet(() -> orderRepository.save(Order.builder()
                        .orderNumber(orderNum)
                        .customer(customer)
                        .deliveryAddress(address)
                        .deliveryCity(city)
                        .deliveryState(state)
                        .orderStatus(normalizedStatus)
                        .orderDate(OffsetDateTime.now())
                        .build()));

        recordEvent(req.getPartnerName(), eventType, orderNum, email, city, "INGESTED");
        return OrderResponseDto.fromEntity(order);
    }

    @Transactional
    public ComplaintResponseDto ingestComplaint(WebhookComplaintRequest req) {
        WebhookOrderRequest orderReq = new WebhookOrderRequest();
        orderReq.setPartnerName(req.getPartnerName());
        orderReq.setOrderNumber(req.getOrderNumber());
        orderReq.setCustomerEmail(req.getCustomerEmail());
        orderReq.setCustomerName(req.getCustomerName());
        orderReq.setCustomerPhone(req.getCustomerPhone());
        orderReq.setDeliveryAddress(req.getDeliveryAddress());
        orderReq.setDeliveryCity(req.getDeliveryCity());
        orderReq.setDeliveryState(req.getDeliveryState());
        orderReq.setOrderStatus(req.getOrderStatus());

        OrderResponseDto syncedOrder = ingestOrder(orderReq);
        Customer customer = customerRepository.findByEmailIgnoreCase(req.getCustomerEmail().trim())
                .orElseThrow();
        Order order = orderRepository.findByOrderNumber(syncedOrder.getOrderNumber()).orElse(null);

        String cityTag = StringUtils.hasText(req.getDeliveryCity()) ? req.getDeliveryCity().trim() : "Chennai";
        String bodyWithContext = req.getEmailBody().trim();
        if (!bodyWithContext.toLowerCase().contains(cityTag.toLowerCase())) {
            bodyWithContext = bodyWithContext + " [Delivery City: " + cityTag + "]";
        }

        Complaint complaint = Complaint.builder()
                .customer(customer)
                .order(order)
                .extractedOrderId(syncedOrder.getOrderNumber())
                .emailSubject(req.getEmailSubject().trim())
                .emailBody(bodyWithContext)
                .complaintType(StringUtils.hasText(req.getComplaintType()) ? req.getComplaintType().trim() : "DELAYED_DELIVERY")
                .urgency(StringUtils.hasText(req.getUrgency()) ? req.getUrgency().trim().toUpperCase() : "HIGH")
                .status("RECEIVED")
                .build();

        Complaint saved = complaintRepository.save(complaint);
        recordEvent(req.getPartnerName(), "COMPLAINT_CREATED", syncedOrder.getOrderNumber(), req.getCustomerEmail().trim(), cityTag, "INGESTED");
        return ComplaintResponseDto.fromEntity(saved);
    }

    private void recordEvent(String partnerName, String eventType, String orderNumber, String email, String city, String status) {
        String partner = StringUtils.hasText(partnerName) ? partnerName.trim() : "Custom Delivery App";
        OffsetDateTime now = OffsetDateTime.now();
        if ("INGESTED".equals(status)) {
            partnerCounts.put(partner, partnerCounts.getOrDefault(partner, 0) + 1);
        }
        partnerLastSync.put(partner, now);

        recentLogs.add(0, WebhookEventLogDto.builder()
                .eventId("WH-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase())
                .partnerName(partner)
                .eventType(eventType)
                .orderNumber(orderNumber)
                .customerEmail(email)
                .deliveryCity(city)
                .status(status)
                .receivedAt(now)
                .build());

        while (recentLogs.size() > 25) {
            recentLogs.remove(recentLogs.size() - 1);
        }
    }

    public List<PartnerStatusDto> getPartners() {
        List<PartnerStatusDto> list = new ArrayList<>();
        boolean srConn = isPartnerConnectedById("shiprocket");
        boolean dlvConn = isPartnerConnectedById("delhivery");
        boolean cstConn = isPartnerConnectedById("custom-app");

        list.add(PartnerStatusDto.builder()
                .id("shiprocket")
                .name("Shiprocket Logistics")
                .type("Webhook + REST Sync")
                .status(srConn ? "Connected" : "Disconnected")
                .connected(srConn)
                .authMode("X-API-Key")
                .ingestedCount(partnerCounts.getOrDefault("Shiprocket Logistics", 0))
                .lastSyncAt(partnerLastSync.get("Shiprocket Logistics"))
                .build());
        list.add(PartnerStatusDto.builder()
                .id("delhivery")
                .name("Delhivery Express")
                .type("Webhook + Orders Feed")
                .status(dlvConn ? "Connected" : "Disconnected")
                .connected(dlvConn)
                .authMode("X-API-Key")
                .ingestedCount(partnerCounts.getOrDefault("Delhivery Express", 0))
                .lastSyncAt(partnerLastSync.get("Delhivery Express"))
                .build());
        list.add(PartnerStatusDto.builder()
                .id("custom-app")
                .name("Custom Delivery App")
                .type("Universal JSON Connector")
                .status(cstConn ? "Connected" : "Disconnected")
                .connected(cstConn)
                .authMode("X-API-Key")
                .ingestedCount(partnerCounts.getOrDefault("Custom Delivery App", 0))
                .lastSyncAt(partnerLastSync.get("Custom Delivery App"))
                .build());
        return list;
    }

    public List<WebhookEventLogDto> getRecentLogs() {
        return List.copyOf(recentLogs);
    }
}
