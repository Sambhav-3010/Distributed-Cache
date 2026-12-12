package com.cachegrid.common;

import java.io.IOException;
import java.util.UUID;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class RequestIdFilter extends OncePerRequestFilter {
    public static final String ATTRIBUTE = "cachegrid.requestId";

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {
        String suppliedId = request.getHeader("x-request-id");
        String requestId = suppliedId == null || suppliedId.isBlank()
                ? "req-" + UUID.randomUUID()
                : suppliedId;
        request.setAttribute(ATTRIBUTE, requestId);
        response.setHeader("x-request-id", requestId);
        filterChain.doFilter(request, response);
    }
}
