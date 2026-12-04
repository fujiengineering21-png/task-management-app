package com.taskboard.service;

/** 指定された番号のボードがないことを表す。画面には 404 と日本語のメッセージで返す。 */
public class BoardNotFoundException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public BoardNotFoundException(Long boardId) {
        super("ボードが見つかりません（id=" + boardId + "）");
    }
}
