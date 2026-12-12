package com.cachegrid.cachenode;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.EnableConfigurationProperties;

@SpringBootApplication(scanBasePackages = {"com.cachegrid.cachenode", "com.cachegrid.common"})
@EnableConfigurationProperties(CacheNodeProperties.class)
public class CacheNodeApplication {
    public static void main(String[] args) {
        SpringApplication.run(CacheNodeApplication.class, args);
    }
}
