package com.intern.api.controller;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class RootController {

    @GetMapping({"/", "/status"})
    public Map<String, String> status() {
        return Map.of("status", "running", "service", "user-api");
    }
}