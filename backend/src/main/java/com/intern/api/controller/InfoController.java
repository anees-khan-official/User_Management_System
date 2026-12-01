package com.intern.api.controller;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
public class InfoController {

    @Value("${app.name:User Management System}")
    private String name;

    @Value("${app.version}")
    private String version;

    @Value("${app.environment}")
    private String environment;

    @GetMapping("/api/info")
    public Map<String, String> info() {
        Map<String, String> info = new LinkedHashMap<>();
        info.put("name", name);
        info.put("version", version);
        info.put("environment", environment);
        info.put("javaVersion", System.getProperty("java.version"));
        info.put("time", LocalDateTime.now().toString());
        return info;
    }
}
