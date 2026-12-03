package com.agrimate.gateway.ml;

import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;

/**
 * Farmer-facing authenticated Spring Boot controller mediating Image Storage + FastAPI + PostgreSQL audit.
 */
@RestController
@RequestMapping("/api/v1/plant-health")
public class AgriMateMlController {

    private final AgriMateMlClient mlClient;

    public AgriMateMlController(AgriMateMlClient mlClient) {
        this.mlClient = mlClient;
    }

    @PostMapping("/diagnose")
    public ResponseEntity<Map> diagnosePlantImage(
            @AuthenticationPrincipal Object authenticatedUser,
            @RequestParam("image") MultipartFile image,
            @RequestParam(value = "crop", required = false) String cropHint) throws IOException {
        if (authenticatedUser == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Authentication required"));
        }
        if (image.isEmpty() || image.getSize() > 10 * 1024 * 1024) {
            return ResponseEntity.badRequest().body(Map.of("error", "Upload a non-empty image under 10 MB"));
        }
        ResponseEntity<Map> mlResp = mlClient.predictComplete(image.getBytes(), image.getOriginalFilename(), cropHint);
        // Persist PredictionAuditEntity (requestId, modelVersion, datasetVersion, confidence, predictionStatus) in PostgreSQL here.
        return mlResp;
    }

    @PostMapping("/seasonal-risk")
    public ResponseEntity<Map> evaluateSeasonalRisk(
            @AuthenticationPrincipal Object authenticatedUser,
            @RequestBody Map<String, Object> riskQuery) {
        if (authenticatedUser == null) {
            return ResponseEntity.status(401).body(Map.of("error", "Authentication required"));
        }
        return mlClient.predictSeasonalRisk(riskQuery);
    }
}
