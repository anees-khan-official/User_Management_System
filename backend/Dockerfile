# Stage 1: build
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -q -B dependency:go-offline
COPY src ./src
RUN mvn -q -B clean package -DskipTests

# Stage 2: runtime
FROM eclipse-temurin:17-jre-alpine
# Fonts are needed to draw the CAPTCHA image (Alpine ships without any)
RUN apk add --no-cache fontconfig ttf-dejavu
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
COPY --from=build /build/target/app.war app.war
USER app
ENV SERVER_PORT=8081
# JVM: use up to half of the machine's RAM (Postgres + nginx share the VM),
# G1 garbage collector for short pauses under load.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=50 -XX:InitialRAMPercentage=25 -XX:+UseG1GC -XX:+ExitOnOutOfMemoryError"
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD wget -qO- http://localhost:8081/health || exit 1
ENTRYPOINT ["java","-jar","app.war"]