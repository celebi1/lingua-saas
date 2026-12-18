# syntax=docker/dockerfile:1

FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

COPY Lingua.sln ./
COPY src/Lingua.Api/Lingua.Api.csproj src/Lingua.Api/
RUN dotnet restore src/Lingua.Api/Lingua.Api.csproj

COPY src/ src/
RUN dotnet publish src/Lingua.Api/Lingua.Api.csproj -c Release -o /app/publish /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS final
WORKDIR /app

# Fonts for QuestPDF (Turkish, Cyrillic, Arabic) + curl for healthchecks
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        curl \
        fontconfig \
        libfontconfig1 \
        libfreetype6 \
        fonts-dejavu \
        fonts-dejavu-core \
        fonts-liberation \
        fonts-noto \
    && fc-cache -f \
    && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/publish ./
RUN mkdir -p /app/wwwroot/uploads

ENV ASPNETCORE_URLS=http://+:8080 \
    DOTNET_EnableDiagnostics=0

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS http://localhost:8080/health || exit 1

ENTRYPOINT ["dotnet", "Lingua.Api.dll"]
