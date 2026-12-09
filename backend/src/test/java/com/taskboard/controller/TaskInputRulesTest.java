package com.taskboard.controller;

import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.taskboard.entity.TaskPriority;
import com.taskboard.entity.TaskStatus;
import com.taskboard.repository.BoardRepository;
import com.taskboard.repository.LabelRepository;
import com.taskboard.repository.TaskRepository;
import com.taskboard.service.TaskService;
import java.util.stream.Collectors;
import java.util.stream.LongStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/**
 * 入力チェックの決まり（API設計 3.4・3.6・3.8）を、画面から届く JSON の形で確かめる。
 * 入口（controller）と service は本物を使い、データベースの入口だけを作り物にする。
 * 作り物は何も見つけないので、チェックに通った中身は「ボードがない・タスクがない」の 404 になる。
 */
@WebMvcTest(TaskController.class)
@Import(TaskService.class)
class TaskInputRulesTest {

    @Autowired private MockMvc mockMvc;

    @MockitoBean private BoardRepository boardRepository;

    @MockitoBean private TaskRepository taskRepository;

    @MockitoBean private LabelRepository labelRepository;

    static Stream<Arguments> invalidContents() {
        String tooLongTitle = "あ".repeat(101);
        String tooLongDescription = "あ".repeat(1001);
        return Stream.of(
                Arguments.of("中身がすべて空", "{}", "タイトルを入力してください"),
                Arguments.of("タイトルが空白だけ", "{\"title\":\"  　 \"}", "タイトルを入力してください"),
                Arguments.of("タイトルが101文字", content(tooLongTitle), "タイトルは100文字までです"),
                Arguments.of("タイトルに NUL", content("資料\\u0000印刷"), "使えない文字が含まれています"),
                Arguments.of(
                        "タイトルが長くて NUL もある（NUL が先）",
                        content(tooLongTitle + "\\u0000"),
                        "使えない文字が含まれています"),
                Arguments.of(
                        "説明が1001文字",
                        content("題", "\"description\":\"" + tooLongDescription + "\""),
                        "説明は1000文字までです"),
                Arguments.of(
                        "説明に NUL", content("題", "\"description\":\"説明\\u0000\""), "使えない文字が含まれています"),
                Arguments.of(
                        "説明が長くて NUL もある（長さが先）",
                        content("題", "\"description\":\"" + tooLongDescription + "\\u0000\""),
                        "説明は1000文字までです"),
                Arguments.of(
                        "説明が長く、カラムもない（説明が先）",
                        "{\"title\":\"題\",\"description\":\"" + tooLongDescription + "\"}",
                        "説明は1000文字までです"),
                Arguments.of("カラムがない", "{\"title\":\"題\"}", "カラムを選んでください"),
                Arguments.of(
                        "カラムがなく、優先度も違う（カラムが先）",
                        "{\"title\":\"題\",\"priority\":\"urgent\"}",
                        "カラムを選んでください"),
                Arguments.of(
                        "カラムが決まった値でない",
                        "{\"title\":\"題\",\"status\":\"archived\"}",
                        "カラムの値が正しくありません"),
                Arguments.of("カラムが空の文字", "{\"title\":\"題\",\"status\":\"\"}", "カラムの値が正しくありません"),
                Arguments.of(
                        "優先度が決まった値でない", content("題", "\"priority\":\"urgent\""), "優先度の値が正しくありません"),
                Arguments.of("優先度が空の文字", content("題", "\"priority\":\"\""), "優先度の値が正しくありません"),
                Arguments.of(
                        "優先度も期限も違う（優先度が先）",
                        content("題", "\"priority\":\"urgent\",\"dueDate\":\"1899-12-31\""),
                        "優先度の値が正しくありません"),
                Arguments.of(
                        "期限が古すぎる", content("題", "\"dueDate\":\"1899-12-31\""), "期限の日付が正しくありません"),
                Arguments.of(
                        "期限が先すぎる", content("題", "\"dueDate\":\"+10000-01-01\""), "期限の日付が正しくありません"),
                Arguments.of(
                        "期限もラベルも違う（期限が先）",
                        content("題", "\"dueDate\":\"1899-12-31\",\"labelIds\":[null]"),
                        "期限の日付が正しくありません"),
                Arguments.of(
                        "ラベルが null だけ", content("題", "\"labelIds\":[null]"), "選べないラベルが含まれています"),
                Arguments.of("ラベルに null", content("題", "\"labelIds\":[3,null]"), "選べないラベルが含まれています"),
                Arguments.of(
                        "違うラベルが21個",
                        content("題", "\"labelIds\":[" + numbers(21) + "]"),
                        "選べないラベルが含まれています"));
    }

    static Stream<Arguments> acceptedContents() {
        return Stream.of(
                Arguments.of("前後の空白を除いて、絵文字100文字", content("  " + "😀".repeat(100) + "  ")),
                Arguments.of(
                        "前後の空白を除いて、説明1000文字",
                        content("題", "\"description\":\"  " + "あ".repeat(1000) + "  \"")),
                Arguments.of("説明が空白だけ", content("題", "\"description\":\"   \"")),
                Arguments.of("期限の下の端", content("題", "\"dueDate\":\"1900-01-01\"")),
                Arguments.of("期限の上の端", content("題", "\"dueDate\":\"9999-12-31\"")),
                Arguments.of("ラベルが空", content("題", "\"labelIds\":[]")),
                Arguments.of("違うラベルが20個", content("題", "\"labelIds\":[" + numbers(20) + "]")),
                Arguments.of(
                        "同じラベルが21回（まとめると1個）",
                        content("題", "\"labelIds\":[" + "3,".repeat(20) + "3]")));
    }

    static Stream<Arguments> invalidMoves() {
        return Stream.of(
                Arguments.of("中身がすべて空", "{}", "カラムを選んでください"),
                Arguments.of("カラムがなく、位置も違う", "{\"position\":-1}", "カラムを選んでください"),
                Arguments.of("カラムが違い、位置もない", "{\"status\":\"archived\"}", "カラムの値が正しくありません"),
                Arguments.of("位置がない", "{\"status\":\"todo\"}", "置く位置を指定してください"),
                Arguments.of(
                        "位置がマイナス", "{\"status\":\"todo\",\"position\":-1}", "置く位置の値が正しくありません"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidContents")
    @DisplayName("作成：チェックに通らなければ、最初に引っかかった1つの文を返し、データベースを見ない")
    void createReturnsFirstError(String name, String body, String message) throws Exception {
        expectInvalid(post("/api/boards/9999/tasks"), body, message);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidContents")
    @DisplayName("書き換え：チェックの中身と順番は、作成と同じ")
    void updateReturnsFirstError(String name, String body, String message) throws Exception {
        expectInvalid(put("/api/tasks/9999"), body, message);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("acceptedContents")
    @DisplayName("作成：決まりの端の中身はチェックを通り、次のボードの確認へ進む")
    void createAcceptsBoundaryContents(String name, String body) throws Exception {
        mockMvc.perform(json(post("/api/boards/9999/tasks"), body))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("BOARD_NOT_FOUND"));
    }

    @ParameterizedTest
    @EnumSource(TaskStatus.class)
    @DisplayName("カラムは、アプリが使う値がすべて選べる（値を増やしたときの直し忘れを防ぐ）")
    void acceptsEveryStatus(TaskStatus column) throws Exception {
        String body = "{\"title\":\"題\",\"status\":\"" + column.getValue() + "\"}";

        mockMvc.perform(json(post("/api/boards/9999/tasks"), body))
                .andExpect(jsonPath("$.error.code").value("BOARD_NOT_FOUND"));
    }

    @ParameterizedTest
    @EnumSource(TaskPriority.class)
    @DisplayName("優先度は、アプリが使う値がすべて選べる")
    void acceptsEveryPriority(TaskPriority priority) throws Exception {
        String body = content("題", "\"priority\":\"" + priority.getValue() + "\"");

        mockMvc.perform(json(post("/api/boards/9999/tasks"), body))
                .andExpect(jsonPath("$.error.code").value("BOARD_NOT_FOUND"));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("invalidMoves")
    @DisplayName("置き場所の変更：カラム → 位置の順に調べて、最初の1つの文を返す")
    void moveReturnsFirstError(String name, String body, String message) throws Exception {
        expectInvalid(put("/api/tasks/9999/position"), body, message);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("validMoves")
    @DisplayName("置き場所の変更：正しい中身は、次のタスクの確認へ進む")
    void moveAcceptsValidContents(String body) throws Exception {
        mockMvc.perform(json(put("/api/tasks/9999/position"), body))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("TASK_NOT_FOUND"));
    }

    static Stream<String> validMoves() {
        return Stream.of(
                "{\"status\":\"todo\",\"position\":0}",
                "{\"status\":\"doing\",\"position\":1}",
                "{\"status\":\"done\",\"position\":999}");
    }

    private void expectInvalid(MockHttpServletRequestBuilder request, String body, String message)
            throws Exception {
        mockMvc.perform(json(request, body))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").value(nullValue()))
                .andExpect(jsonPath("$.error.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.error.message").value(message));
        verifyNoInteractions(boardRepository, taskRepository, labelRepository);
    }

    private static MockHttpServletRequestBuilder json(
            MockHttpServletRequestBuilder request, String body) {
        return request.contentType(MediaType.APPLICATION_JSON).content(body);
    }

    /** タイトルと、未着手のカラムを持つ中身 */
    private static String content(String title) {
        return "{\"title\":\"" + title + "\",\"status\":\"todo\"}";
    }

    private static String content(String title, String extra) {
        return "{\"title\":\"" + title + "\",\"status\":\"todo\"," + extra + "}";
    }

    private static String numbers(int count) {
        return LongStream.rangeClosed(1, count)
                .mapToObj(Long::toString)
                .collect(Collectors.joining(","));
    }
}
