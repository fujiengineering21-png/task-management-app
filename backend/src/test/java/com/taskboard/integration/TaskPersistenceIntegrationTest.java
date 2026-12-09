package com.taskboard.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.time.LocalDate;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** 保存した中身と並び順が、データベースに正しく入ることを確かめる */
class TaskPersistenceIntegrationTest extends DatabaseIntegrationTest {

    @Test
    @DisplayName("作成した中身がすべての列に保存され、読み直しても同じ")
    void createSavesEveryColumn() throws Exception {
        mockMvc.perform(
                        post("/api/boards/{boardId}/tasks", boardId)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        """
                                        {"title":"  資料を印刷する ","description":"会議の前に10部",\
                                         "status":"doing","priority":"high",\
                                         "dueDate":"2026-11-25","labelIds":[%d,%d]}\
                                        """
                                                .formatted(labelId, labelId)))
                .andExpect(status().isCreated());

        Map<String, Object> row = jdbc.queryForMap("SELECT * FROM taskboard_test.tasks");
        assertThat(row)
                .containsEntry("title", "資料を印刷する")
                .containsEntry("description", "会議の前に10部")
                .containsEntry("status", "doing")
                .containsEntry("priority", "high")
                .containsEntry("position", 0)
                .containsEntry("is_completed", false)
                .containsEntry("due_date", java.sql.Date.valueOf(LocalDate.of(2026, 11, 25)));
        mockMvc.perform(get("/api/boards/{boardId}/tasks", boardId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.data[0].status").value("doing"))
                .andExpect(jsonPath("$.data[0].priority").value("high"))
                .andExpect(jsonPath("$.data[0].dueDate").value("2026-11-25"))
                .andExpect(jsonPath("$.data[0].labels.length()").value(1))
                .andExpect(jsonPath("$.data[0].labels[0].color").value("blue"));
    }

    @Test
    @DisplayName("絵文字100文字のタイトルと1000文字の説明が、そのまま保存できる（数え方がデータベースと同じ）")
    void createSavesTextAtLengthLimit() throws Exception {
        mockMvc.perform(
                        post("/api/boards/{boardId}/tasks", boardId)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"title\":\""
                                                + "😀".repeat(100)
                                                + "\",\"description\":\""
                                                + "😀".repeat(1000)
                                                + "\",\"status\":\"todo\"}"))
                .andExpect(status().isCreated());

        assertThat(
                        jdbc.queryForList(
                                "SELECT char_length(title) FROM taskboard_test.tasks",
                                Integer.class))
                .containsExactly(100);
        assertThat(
                        jdbc.queryForList(
                                "SELECT char_length(description) FROM taskboard_test.tasks",
                                Integer.class))
                .containsExactly(1000);
    }

    @Test
    @DisplayName("全件取得は、未着手 → 作業中 → 完了の順で、カラムの中は position の順")
    void listIsOrderedByColumnAndPosition() throws Exception {
        insertTask("done", 0, "完了A");
        insertTask("todo", 1, "未着手B");
        insertTask("doing", 0, "作業中A");
        insertTask("todo", 0, "未着手A");

        mockMvc.perform(get("/api/boards/{boardId}/tasks", boardId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].title").value("未着手A"))
                .andExpect(jsonPath("$.data[1].title").value("未着手B"))
                .andExpect(jsonPath("$.data[2].title").value("作業中A"))
                .andExpect(jsonPath("$.data[3].title").value("完了A"));
    }

    @Test
    @DisplayName("書き換えでカラムを変えると、移動先の一番下に入り、移動元のすき間が詰まる（R-04）")
    void updateToOtherColumnRenumbersSource() throws Exception {
        insertTask("todo", 0, "A");
        long b = insertTask("todo", 1, "B");
        insertTask("todo", 2, "C");
        insertTask("doing", 0, "D");

        mockMvc.perform(
                        put("/api/tasks/{taskId}", b)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"title\":\"B2\",\"status\":\"doing\",\"labelIds\":["
                                                + labelId
                                                + "]}"))
                .andExpect(status().isOk());

        assertThat(titles("todo")).containsExactly("A", "C");
        assertThat(positions("todo")).containsExactly(0, 1);
        assertThat(titles("doing")).containsExactly("D", "B2");
        assertThat(positions("doing")).containsExactly(0, 1);
        assertThat(countLabelLinks(b)).isEqualTo(1);
    }

    @Test
    @DisplayName("置き場所を変えると、移動先と移動元の順番が振り直されて保存される（F-20）")
    void moveRenumbersBothColumns() throws Exception {
        insertTask("todo", 0, "A");
        long b = insertTask("todo", 1, "B");
        insertTask("doing", 0, "C");
        insertTask("doing", 1, "D");

        mockMvc.perform(
                        put("/api/tasks/{taskId}/position", b)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"status\":\"doing\",\"position\":1}"))
                .andExpect(status().isOk());

        assertThat(titles("todo")).containsExactly("A");
        assertThat(positions("todo")).containsExactly(0);
        assertThat(titles("doing")).containsExactly("C", "B", "D");
        assertThat(positions("doing")).containsExactly(0, 1, 2);
    }

    @Test
    @DisplayName("削除すると、下のタスクが詰まり、ラベルとの結び付きも消える")
    void deleteRenumbersColumnAndRemovesLabelLinks() throws Exception {
        insertTask("todo", 0, "A");
        long b = insertTask("todo", 1, "B");
        insertTask("todo", 2, "C");
        jdbc.update(
                "INSERT INTO taskboard_test.task_labels (task_id, label_id) VALUES (?, ?)",
                b,
                labelId);

        mockMvc.perform(delete("/api/tasks/{taskId}", b)).andExpect(status().isOk());

        assertThat(titles("todo")).containsExactly("A", "C");
        assertThat(positions("todo")).containsExactly(0, 1);
        assertThat(countLabelLinks(b)).isZero();
    }

    private int countLabelLinks(long taskId) {
        Integer count =
                jdbc.queryForObject(
                        "SELECT count(*) FROM taskboard_test.task_labels WHERE task_id = ?",
                        Integer.class,
                        taskId);
        assertThat(count).isNotNull();
        return count;
    }
}
