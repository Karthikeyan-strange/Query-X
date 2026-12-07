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
public class PartnerStatusDto {
    private String id;
    private String name;
    private String type;
    private String status;
    private boolean connected;
    private String authMode;
    private int ingestedCount;
    private OffsetDateTime lastSyncAt;
}
