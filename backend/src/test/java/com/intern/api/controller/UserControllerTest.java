package com.intern.api.controller;

import com.intern.api.dto.UserRequest;
import com.intern.api.model.User;
import com.intern.api.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@WithMockUser(roles = "ADMIN")
class UserControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ObjectMapper objectMapper;

    @BeforeEach
    void setUp() {
        userRepository.deleteAll();
    }

    @Test
    void rootEndpoint_returnsRunning() throws Exception {
        mockMvc.perform(get("/"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("running"))
                .andExpect(jsonPath("$.service").value("user-api"));
    }

    @Test
    void healthEndpoint_returnsUp() throws Exception {
        mockMvc.perform(get("/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.database").value("UP"));
    }

    @Test
    void infoEndpoint_returnsAppMetadata() throws Exception {
        mockMvc.perform(get("/api/info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("User Management System"))
                .andExpect(jsonPath("$.version").exists())
                .andExpect(jsonPath("$.environment").exists());
    }

    @Test
    void createUser_returnsCreated() throws Exception {
        UserRequest req = new UserRequest("John Doe", "john@example.com", 25);

        mockMvc.perform(post("/api/v1/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("John Doe"))
                .andExpect(jsonPath("$.email").value("john@example.com"))
                .andExpect(jsonPath("$.age").value(25))
                .andExpect(jsonPath("$.id").exists());
    }

    @Test
    void createUser_invalidFields_returns400() throws Exception {
        UserRequest invalid = new UserRequest("", "not-an-email", 0);

        mockMvc.perform(post("/api/v1/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(invalid)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("Validation Failed"));
    }

    @Test
    void createUser_duplicateEmail_returns409() throws Exception {
        userRepository.save(new User("John Doe", "john@example.com", 25));

        UserRequest duplicate = new UserRequest("Jane Doe", "john@example.com", 22);

        mockMvc.perform(post("/api/v1/users")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(duplicate)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Conflict"));
    }

    @Test
    void getUserById_notFound_returns404() throws Exception {
        mockMvc.perform(get("/api/v1/users/999"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error").value("Not Found"));
    }

    @Test
    void updateUser_validRequest_returnsUpdated() throws Exception {
        User saved = userRepository.save(new User("Ali Khan", "ali@example.com", 25));
        UserRequest update = new UserRequest("Ali Updated", "ali.new@example.com", 26);

        mockMvc.perform(put("/api/v1/users/" + saved.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(update)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Ali Updated"))
                .andExpect(jsonPath("$.email").value("ali.new@example.com"))
                .andExpect(jsonPath("$.age").value(26));
    }

    @Test
    void updateUser_duplicateEmail_returns409() throws Exception {
        User first = userRepository.save(new User("First User", "first@example.com", 25));
        userRepository.save(new User("Second User", "second@example.com", 30));

        UserRequest conflict = new UserRequest("First User", "second@example.com", 25);

        mockMvc.perform(put("/api/v1/users/" + first.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(conflict)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error").value("Conflict"));
    }

    @Test
    void deleteUser_existingUser_returns200() throws Exception {
        User saved = userRepository.save(new User("Ali Khan", "ali@example.com", 28));

        mockMvc.perform(delete("/api/v1/users/" + saved.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("User deleted successfully"));

        mockMvc.perform(get("/api/v1/users/" + saved.getId()))
                .andExpect(status().isNotFound());
    }
}
