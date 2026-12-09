package com.taskboard.dto;

import jakarta.validation.GroupSequence;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;

/**
 * タスクの置き場所を変えるときに画面から届く中身（PUT /api/tasks/{taskId}/position。D&D）。
 * 置き場所だけを受け取り、タイトルなどほかの項目は受け取らない。調べる順番は下の {@code @GroupSequence}。
 *
 * @param status   移動先のカラム（todo・doing・done）
 * @param position 移動先のカラムで、上から何番目に置くか（0 がいちばん上）
 */
@GroupSequence({
    CheckOrder.StatusRequired.class,
    CheckOrder.StatusValue.class,
    CheckOrder.PositionRequired.class,
    CheckOrder.PositionValue.class,
    MoveTaskRequest.class
})
public record MoveTaskRequest(
        @NotNull(
                        message = CreateTaskRequest.STATUS_REQUIRED_MESSAGE,
                        groups = CheckOrder.StatusRequired.class)
                @Pattern(
                        regexp = CreateTaskRequest.STATUS_VALUES,
                        message = CreateTaskRequest.STATUS_VALUE_MESSAGE,
                        groups = CheckOrder.StatusValue.class)
                String status,
        @NotNull(message = "置く位置を指定してください", groups = CheckOrder.PositionRequired.class)
                @PositiveOrZero(
                        message = "置く位置の値が正しくありません",
                        groups = CheckOrder.PositionValue.class)
                Integer position) {}
