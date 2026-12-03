package com.agrimate.gateway.ml;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.*;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.Map;

/**
 * Service-to-service client forwarding verified uploads from Spring Boot to FastAPI ML Service.
 * Never fabricates plant-health predictions when FastAPI rejects or times out.
 */
@Service
public class AgriMateMlClient {

    private final RestTemplate restTemplate;
    private final String mlBaseUrl;
    private final String mlApiKey;

    public AgriMateMlClient(
            @Value("${agrimate.ml.base-url:http://127.0.0.1:8000}") String mlBaseUrl,
            @Value("${agrimate.ml.api-key:}") String mlApiKey,
            @Value("${agrimate.ml.timeout-ms:12000}") int timeoutMs) {
        this.mlBaseUrl = mlBaseUrl.replaceAll("/+$", "");
        this.mlApiKey = mlApiKey;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(3000));
        factory.setReadTimeout(Duration.ofMillis(timeoutMs));
        this.restTemplate = new RestTemplate(factory);
    }

    public ResponseEntity<Map> predictComplete(byte[] imageBytes, String filename, String cropHint) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        if (mlApiKey != null && !mlApiKey.isBlank()) {
            headers.set("X-API-Key", mlApiKey);
        }

        ByteArrayResource fileResource = new ByteArrayResource(imageBytes) {
            @Override
            public String getFilename() {
                return (filename == null || filename.isBlank()) ? "upload.jpg" : filename;
            }
        };

        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("image", fileResource);
        if (cropHint != null && !cropHint.isBlank()) {
            body.add("crop", cropHint.trim());
        }

        HttpEntity<MultiValueMap<String, Object>> entity = new HttpEntity<>(body, headers);
        try {
            return restTemplate.exchange(mlBaseUrl + "/predict/complete", HttpMethod.POST, entity, Map.class);
        } catch (HttpStatusCodeException ex) {
            // Preserve structured 400/422 quality rejection or 503 model unavailability cleanly
            return ResponseEntity.status(ex.getStatusCode()).body(Map.of(
                    "status", "ml_error",
                    "http_status", ex.getStatusCode().value(),
                    "detail", ex.getResponseBodyAsString()
            ));
        } catch (ResourceAccessException timeoutOrOffline) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                    "status", "ml_service_unavailable",
                    "prediction_status", "Service unavailable",
                    "expert_review_required", true,
                    "error", "AgriMate FastAPI ML service unreachable or timed out; do not apply treatments blindly."
            ));
        }
    }

    public ResponseEntity<Map> predictSeasonalRisk(Map<String, Object> requestPayload) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (mlApiKey != null && !mlApiKey.isBlank()) {
            headers.set("X-API-Key", mlApiKey);
        }
        try {
            return restTemplate.exchange(
                    mlBaseUrl + "/predict/risk",
                    HttpMethod.POST,
                    new HttpEntity<>(requestPayload, headers),
                    Map.class
            );
        } catch (ResourceAccessException ex) {
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of(
                    "risk_category", "Insufficient data",
                    "error", "Seasonal risk ML endpoint unreachable."
            ));
        }
    }
}
