package com.taskboard.service;

/** 指定された番号のタスクがないことを表す。画面には 404 と日本語のメッセージで返す。 */
public class TaskNotFoundException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public TaskNotFoundException(Long taskId) {
        super("タスクが見つかりません（id=" + taskId + "）");
    }
}
