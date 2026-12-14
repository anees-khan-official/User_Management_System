package com.intern.api.service;

import com.intern.api.dto.UserRequest;
import com.intern.api.dto.UserResponse;
import com.intern.api.exception.DuplicateEmailException;
import com.intern.api.exception.ResourceNotFoundException;
import com.intern.api.model.User;
import com.intern.api.repository.UserRepository;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class UserService {

    private final UserRepository userRepository;

    public UserService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    public List<UserResponse> getAllUsers() {
        return userRepository.findAll().stream()
                .map(UserResponse::fromEntity)
                .toList();
    }

    public UserResponse getUserById(Long id) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + id));
        return UserResponse.fromEntity(user);
    }

    public UserResponse createUser(UserRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new DuplicateEmailException("Email already exists: " + normalizedEmail);
        }
        User user = new User(request.getName().trim(), normalizedEmail, request.getAge());
        User saved = userRepository.save(user);
        return UserResponse.fromEntity(saved);
    }

    public UserResponse updateUser(Long id, UserRequest request) {
        User user = userRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + id));
        String normalizedEmail = request.getEmail().trim().toLowerCase();
        if (userRepository.existsByEmailAndIdNot(normalizedEmail, id)) {
            throw new DuplicateEmailException("Email already exists: " + normalizedEmail);
        }
        user.setName(request.getName().trim());
        user.setEmail(normalizedEmail);
        user.setAge(request.getAge());
        User updated = userRepository.save(user);
        return UserResponse.fromEntity(updated);
    }

    public UserResponse getMyProfile(String authEmail) {
        String normalized = authEmail.trim().toLowerCase();
        User user = userRepository.findByEmail(normalized)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with email: " + normalized));
        return UserResponse.fromEntity(user);
    }

    public UserResponse saveOrUpdateMyProfile(String authEmail, UserRequest request) {
        String normalizedAuth = authEmail.trim().toLowerCase();
        return userRepository.findByEmail(normalizedAuth)
                .map(existing -> updateUser(existing.getId(), request))
                .orElseGet(() -> createUser(request));
    }

    public void deleteUser(Long id) {
        if (!userRepository.existsById(id)) {
            throw new ResourceNotFoundException("User not found with id: " + id);
        }
        userRepository.deleteById(id);
    }
}
