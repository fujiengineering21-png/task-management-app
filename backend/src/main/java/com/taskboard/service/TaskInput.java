package com.taskboard.service;

import com.taskboard.dto.CreateTaskRequest;
import com.taskboard.entity.TaskPriority;
import com.taskboard.entity.TaskStatus;
import java.time.LocalDate;
import java.util.Set;

/**
 * 画面から届いた中身を、保存で使う型（enum と Set）にしたもの。
 * 中身のチェックは、入口（TaskController の {@code @Valid}）で済んでいる。
 */
record TaskInput(
        String title,
        String description,
        TaskStatus status,
        TaskPriority priority,
        LocalDate dueDate,
        Set<Long> labelIds) {

    static TaskInput from(CreateTaskRequest request) {
        return new TaskInput(
                request.title(),
                request.description(),
                TaskStatus.fromValue(request.status()),
                request.priority() == null ? null : TaskPriority.fromValue(request.priority()),
                request.dueDate(),
                request.labelIds() == null ? Set.of() : Set.copyOf(request.labelIds()));
    }
}
