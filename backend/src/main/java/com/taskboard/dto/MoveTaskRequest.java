package com.taskboard.dto;

/**
 * タスクの置き場所を変えるときに画面から届く中身（PUT /api/tasks/{taskId}/position。D&D）。
 * 置き場所だけを受け取り、タイトルなどほかの項目は受け取らない。
 *
 * @param status   移動先のカラム（todo・doing・done）
 * @param position 移動先のカラムで、上から何番目に置くか（0 がいちばん上）
 */
public record MoveTaskRequest(String status, Integer position) {
}
