package com.cachegrid.gateway;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.cachegrid.common.ApiException;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import tools.jackson.databind.json.JsonMapper;

class OperatorAuthorizationInterceptorTest {
    @Test
    void authenticatedOperatorIdentityIsAttachedToSensitiveRequests() throws Exception {
        GatewayProperties properties = new GatewayProperties();
        properties.setOperatorAuthRequired(true);
        properties.setOperatorApiKeys("{\"alice\":\"secret-a\",\"bob\":\"secret-b\"}");
        OperatorAuthorizationInterceptor interceptor = new OperatorAuthorizationInterceptor(
                properties, JsonMapper.builder().build());
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/recommendations/rec-1/approve");
        request.addHeader("Authorization", "Bearer secret-b");

        assertThat(interceptor.preHandle(request, new MockHttpServletResponse(), new Object())).isTrue();
        assertThat(request.getAttribute(OperatorAuthorizationInterceptor.OPERATOR_ID_ATTRIBUTE)).isEqualTo("bob");
    }

    @Test
    void invalidCredentialIsRejectedForPolicyChanges() {
        GatewayProperties properties = new GatewayProperties();
        properties.setOperatorAuthRequired(true);
        properties.setOperatorApiKeys("{\"alice\":\"secret-a\"}");
        OperatorAuthorizationInterceptor interceptor = new OperatorAuthorizationInterceptor(
                properties, JsonMapper.builder().build());
        MockHttpServletRequest request = new MockHttpServletRequest("PUT", "/api/v1/rate-limits/policies/default");
        request.addHeader("Authorization", "Bearer wrong");

        assertThatThrownBy(() -> interceptor.preHandle(request, new MockHttpServletResponse(), new Object()))
                .isInstanceOfSatisfying(ApiException.class,
                        error -> assertThat(error.status()).isEqualTo(401));
    }
}
