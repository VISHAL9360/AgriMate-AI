# AgriMate Spring Boot Gateway Integration (`integrations/spring-boot/`)

The live backend in this repository is **Node.js (Express 5 + Mongoose)** ([server.js](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/agri/agrimate/backend/server.js)). Because enterprise deployments or future microservices often route farmer uploads through a **Spring Boot + PostgreSQL** API gateway (`Farmer -> Frontend -> Spring Boot -> Image Storage -> FastAPI ML Service -> Model Router -> Spring Boot -> PostgreSQL`), this reference adapter provides ready-to-compile Spring Boot 3.4 / Java 21 integration code.

## Key Responsibilities Kept Strictly Separate

1. **Spring Boot (`AgriMateMlController` + `AgriMateMlClient`):** User authentication/authorization, farm/plot ownership verification, image archival, audit logging (`PredictionAuditEntity` in PostgreSQL), timeout/circuit-breaking (`503/504` safe error propagation — never fabricating diagnoses when ML is down).
2. **FastAPI (`ml_platform.api.app`):** Pure ML execution (`X-API-Key` authenticated, rate-limited, Pydantic validated, `model_version` + `dataset_version` stamped on every response).

See [AgriMateMlClient.java](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/integrations/spring-boot/AgriMateMlClient.java), [AgriMateMlController.java](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/integrations/spring-boot/AgriMateMlController.java), and [PredictionAuditEntity.java](file:///c:/Users/Admin/OneDrive/Desktop/agri-main/agri-main/integrations/spring-boot/PredictionAuditEntity.java).
