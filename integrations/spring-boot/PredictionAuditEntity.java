package com.agrimate.gateway.ml;

import jakarta.persistence.*;
import java.time.Instant;

/**
 * PostgreSQL entity persisting every FastAPI prediction alongside model_version and dataset_version.
 */
@Entity
@Table(name = "prediction_audit_records")
public class PredictionAuditEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String requestId;

    @Column(nullable = false)
    private Long farmerUserId;

    private String crop;
    private String predictedCondition;
    private String conditionType;
    private Double confidence;
    private String predictionStatus;
    private String severityStatus;

    @Column(nullable = false)
    private String modelVersion;

    @Column(nullable = false)
    private String datasetVersion;

    private String imageStorageUri;
    private Instant createdAt = Instant.now();

    public String getRequestId() { return requestId; }
    public void setRequestId(String requestId) { this.requestId = requestId; }
    public Long getFarmerUserId() { return farmerUserId; }
    public void setFarmerUserId(Long farmerUserId) { this.farmerUserId = farmerUserId; }
    public String getCrop() { return crop; }
    public void setCrop(String crop) { this.crop = crop; }
    public String getPredictedCondition() { return predictedCondition; }
    public void setPredictedCondition(String predictedCondition) { this.predictedCondition = predictedCondition; }
    public String getConditionType() { return conditionType; }
    public void setConditionType(String conditionType) { this.conditionType = conditionType; }
    public Double getConfidence() { return confidence; }
    public void setConfidence(Double confidence) { this.confidence = confidence; }
    public String getPredictionStatus() { return predictionStatus; }
    public void setPredictionStatus(String predictionStatus) { this.predictionStatus = predictionStatus; }
    public String getSeverityStatus() { return severityStatus; }
    public void setSeverityStatus(String severityStatus) { this.severityStatus = severityStatus; }
    public String getModelVersion() { return modelVersion; }
    public void setModelVersion(String modelVersion) { this.modelVersion = modelVersion; }
    public String getDatasetVersion() { return datasetVersion; }
    public void setDatasetVersion(String datasetVersion) { this.datasetVersion = datasetVersion; }
    public String getImageStorageUri() { return imageStorageUri; }
    public void setImageStorageUri(String imageStorageUri) { this.imageStorageUri = imageStorageUri; }
    public Instant getCreatedAt() { return createdAt; }
}
