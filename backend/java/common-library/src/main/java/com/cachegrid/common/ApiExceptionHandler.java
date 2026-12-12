package com.cachegrid.common;

import java.time.Instant;
import java.util.Map;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.NoHandlerFoundException;

@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ApiError> handleApiException(ApiException error, HttpServletRequest request) {
        return response(error.status(), error.code(), error.getMessage(), request, error.details());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException error, HttpServletRequest request) {
        String message = error.getBindingResult().getFieldErrors().stream()
                .findFirst()
                .map(field -> field.getField() + " " + field.getDefaultMessage())
                .orElse("Request validation failed");
        return response(400, "INVALID_INPUT", message, request, null);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiError> handleUnreadableBody(HttpMessageNotReadableException error, HttpServletRequest request) {
        return response(400, "INVALID_INPUT", "Request body is invalid", request, null);
    }

    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ApiError> handleMissingParameter(
            MissingServletRequestParameterException error, HttpServletRequest request) {
        return response(400, "INVALID_INPUT", error.getParameterName() + " is required", request, null);
    }

    @ExceptionHandler(NoHandlerFoundException.class)
    public ResponseEntity<ApiError> handleNotFound(NoHandlerFoundException error, HttpServletRequest request) {
        return response(404, "ROUTE_NOT_FOUND", "Route not found: " + request.getMethod() + " " + request.getRequestURI(), request, null);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> handleUnexpected(Exception error, HttpServletRequest request) {
        return response(500, "INTERNAL_ERROR", "Internal server error", request, null);
    }

    private ResponseEntity<ApiError> response(
            int status, String code, String message, HttpServletRequest request, Map<String, Object> details) {
        Object requestId = request.getAttribute(RequestIdFilter.ATTRIBUTE);
        ApiError body = new ApiError(Instant.now(), status, code, message,
                request.getRequestURI(), requestId == null ? null : requestId.toString(), details);
        return ResponseEntity.status(HttpStatus.valueOf(status)).body(body);
    }
}
