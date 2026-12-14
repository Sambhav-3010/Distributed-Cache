FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /workspace
COPY . .
RUN mvn -B -pl gateway-service -am package -DskipTests

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /workspace/gateway-service/target/cachegrid-gateway-0.1.0-SNAPSHOT.jar app.jar
USER 10001:10001
EXPOSE 8001
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
