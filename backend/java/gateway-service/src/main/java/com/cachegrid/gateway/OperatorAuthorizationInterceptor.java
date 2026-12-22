package com.cachegrid.gateway;

import com.cachegrid.common.ApiException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

@Component
public class OperatorAuthorizationInterceptor implements HandlerInterceptor, WebMvcConfigurer {
    public static final String OPERATOR_ID_ATTRIBUTE = "cachegrid.operatorId";
    private final Map<String, String> apiKeys;
    private final boolean enabled;

    public OperatorAuthorizationInterceptor(GatewayProperties properties, JsonMapper jsonMapper) {
        Map<String, String> configured = parseApiKeys(
                readConfiguredKeys(properties), jsonMapper);
        if (properties.isOperatorAuthRequired() && configured.isEmpty()) {
            throw new IllegalStateException("OPERATOR_API_KEYS must define at least one identity when operator auth is required");
        }
        this.apiKeys = Map.copyOf(configured);
        this.enabled = properties.isOperatorAuthRequired() || !configured.isEmpty();
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this).addPathPatterns(
                "/api/v1/rate-limits/policies/default",
                "/api/v1/recommendations/*/approve",
                "/api/v1/recommendations/*/reject",
                "/api/v1/recommendations/*/apply");
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        boolean protectedOperation = ("PUT".equalsIgnoreCase(request.getMethod())
                && "/api/v1/rate-limits/policies/default".equals(request.getRequestURI()))
                || ("POST".equalsIgnoreCase(request.getMethod())
                && request.getRequestURI().matches("/api/v1/recommendations/[^/]+/(approve|reject|apply)"));
        if (!protectedOperation || !enabled) return true;

        String authorization = request.getHeader("Authorization");
        String token = authorization != null && authorization.startsWith("Bearer ")
                ? authorization.substring("Bearer ".length()).trim() : "";
        String identity = findIdentity(token);
        if (identity == null) {
            throw new ApiException(401, "OPERATOR_AUTH_REQUIRED", "A valid operator credential is required");
        }
        request.setAttribute(OPERATOR_ID_ATTRIBUTE, identity);
        return true;
    }

    private String findIdentity(String token) {
        byte[] candidate = token.getBytes(StandardCharsets.UTF_8);
        String match = null;
        for (Map.Entry<String, String> entry : apiKeys.entrySet()) {
            boolean equal = MessageDigest.isEqual(candidate, entry.getValue().getBytes(StandardCharsets.UTF_8));
            if (equal) match = entry.getKey();
        }
        return match;
    }

    private static Map<String, String> parseApiKeys(String configured, JsonMapper jsonMapper) {
        if (configured == null || configured.isBlank()) return Map.of();
        try {
            JsonNode root = jsonMapper.readTree(configured);
            if (root == null || !root.isObject()) throw new IllegalArgumentException("expected a JSON object");
            Map<String, String> result = new LinkedHashMap<>();
            for (String identity : root.propertyNames()) {
                JsonNode value = root.get(identity);
                if (identity.isBlank() || value == null || !value.isString() || value.asString().isBlank()) {
                    throw new IllegalArgumentException("operator identities and credentials must be non-empty strings");
                }
                result.put(identity, value.asString());
            }
            return result;
        } catch (RuntimeException error) {
            throw new IllegalStateException("OPERATOR_API_KEYS must be a JSON object mapping operator identities to credentials", error);
        }
    }

    private static String readConfiguredKeys(GatewayProperties properties) {
        String path = properties.getOperatorApiKeysFile();
        if (path == null || path.isBlank()) return properties.getOperatorApiKeys();
        try {
            return Files.readString(Path.of(path), StandardCharsets.UTF_8);
        } catch (Exception error) {
            throw new IllegalStateException("Unable to read operator credentials from configured secret file", error);
        }
    }
}
