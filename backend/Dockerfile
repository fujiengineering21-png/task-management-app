# APIサーバー（Spring Boot）を動かす箱の作り方
# 1段目で組み立てて、2段目には動かすのに必要な jar だけを写す（箱が小さくなる）

FROM eclipse-temurin:25-jdk AS build
WORKDIR /app
COPY gradlew settings.gradle build.gradle ./
COPY gradle ./gradle
COPY config ./config
COPY src ./src
# Gradle がダウンロードした部品は取っておき、次の組み立てで使い回す
RUN --mount=type=cache,target=/root/.gradle ./gradlew --no-daemon bootJar

FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /app/build/libs/*.jar app.jar
# 管理者（root）ではないユーザーで動かす
USER 10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
