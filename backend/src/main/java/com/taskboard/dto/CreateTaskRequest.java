package com.taskboard.dto;

import jakarta.validation.GroupSequence;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import org.hibernate.validator.constraints.CodePointLength;

/**
 * タスクを作る・書き換えるときに画面から届く中身（POST /api/boards/{boardId}/tasks・PUT /api/tasks/{taskId}）。
 * 作成と書き換えで同じ形を使う。
 * id・position・completed は受け取らない（id はデータベース、position はサーバーが決める。チェックは別の操作で変える）。
 *
 * <p>受け取ったときに整えて（前後の空白を取る・同じラベル番号をまとめる）から、下の決まりで調べる。
 * 調べる順番は下の {@code @GroupSequence}。文字数は、データベース（VARCHAR）と同じく1文字ずつ数える（絵文字も1文字）。
 *
 * @param title       タイトル（必須。100文字まで）
 * @param description 説明（1000文字まで。null か空白だけなら「説明なし」）
 * @param status      カラム（todo・doing・done）
 * @param priority    優先度（high・medium・low。null＝なし）
 * @param dueDate     期限（"2026-11-25" の形。null＝なし）
 * @param labelIds    付けるラベルの番号（20個まで。同じボードのものだけ。null＝なし）
 */
@GroupSequence({
    CheckOrder.TitleRequired.class,
    CheckOrder.TitleCharacters.class,
    CheckOrder.TitleLength.class,
    CheckOrder.DescriptionLength.class,
    CheckOrder.DescriptionCharacters.class,
    CheckOrder.StatusRequired.class,
    CheckOrder.StatusValue.class,
    CheckOrder.PriorityValue.class,
    CheckOrder.DueDateRange.class,
    CheckOrder.Labels.class,
    CreateTaskRequest.class
})
public record CreateTaskRequest(
        @NotEmpty(message = "タイトルを入力してください", groups = CheckOrder.TitleRequired.class)
                @Pattern(
                        regexp = CreateTaskRequest.WITHOUT_NUL,
                        message = CreateTaskRequest.UNUSABLE_CHARACTER_MESSAGE,
                        groups = CheckOrder.TitleCharacters.class)
                @CodePointLength(
                        max = 100,
                        message = "タイトルは{max}文字までです",
                        groups = CheckOrder.TitleLength.class)
                String title,
        @CodePointLength(
                        max = 1000,
                        message = "説明は{max}文字までです",
                        groups = CheckOrder.DescriptionLength.class)
                @Pattern(
                        regexp = CreateTaskRequest.WITHOUT_NUL,
                        message = CreateTaskRequest.UNUSABLE_CHARACTER_MESSAGE,
                        groups = CheckOrder.DescriptionCharacters.class)
                String description,
        @NotNull(
                        message = CreateTaskRequest.STATUS_REQUIRED_MESSAGE,
                        groups = CheckOrder.StatusRequired.class)
                @Pattern(
                        regexp = CreateTaskRequest.STATUS_VALUES,
                        message = CreateTaskRequest.STATUS_VALUE_MESSAGE,
                        groups = CheckOrder.StatusValue.class)
                String status,
        @Pattern(
                        regexp = "high|medium|low",
                        message = "優先度の値が正しくありません",
                        groups = CheckOrder.PriorityValue.class)
                String priority,
        @DueDateInRange(groups = CheckOrder.DueDateRange.class) LocalDate dueDate,
        // 1つのボードのラベルは最大20個（R-17）。これより多い番号は、そもそも選べない
        @Size(
                        max = 20,
                        message = CreateTaskRequest.INVALID_LABEL_MESSAGE,
                        groups = CheckOrder.Labels.class)
                List<
                                @NotNull(
                                        message = CreateTaskRequest.INVALID_LABEL_MESSAGE,
                                        groups = CheckOrder.Labels.class)
                                Long>
                        labelIds) {

    /** 選べないラベルがあるときの文。ボードのラベルかどうかは、データベースを見る TaskService で調べる。 */
    public static final String INVALID_LABEL_MESSAGE = "選べないラベルが含まれています";

    static final String STATUS_VALUES = "todo|doing|done";
    static final String STATUS_REQUIRED_MESSAGE = "カラムを選んでください";
    static final String STATUS_VALUE_MESSAGE = "カラムの値が正しくありません";

    /** NUL 文字（\x00）は PostgreSQL の文字の列に入れられず、保存で 500 になるため、先にはじく。 */
    static final String WITHOUT_NUL = "[^\\x00]*";

    static final String UNUSABLE_CHARACTER_MESSAGE = "使えない文字が含まれています";

    public CreateTaskRequest {
        // 前後の空白を取ってから文字数を数える（R-03, R-05, R-06）
        title = title == null ? "" : title.strip();
        // 空白だけの説明は「説明なし」（null）にする
        description = description == null || description.isBlank() ? null : description.strip();
        // 同じ番号は1つにまとめてから数える。null の要素は残して、上のチェックではじく
        // 渡されたリストを外から書き換えられないように、複写して持つ
        labelIds =
                labelIds == null
                        ? null
                        : Collections.unmodifiableList(
                                new ArrayList<>(new LinkedHashSet<>(labelIds)));
    }
}
