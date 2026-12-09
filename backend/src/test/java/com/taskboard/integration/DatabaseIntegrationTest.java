package com.taskboard.integration;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * 本物の PostgreSQL を使う結合テストの土台。Flyway・SQL・保存・ロックを、作り物なしで確かめる。
 * 先に {@code docker compose up -d} でデータベースを起動しておく。サーバーのポートは開かない（MockMvc で呼ぶ）。
 * テスト専用のスキーマ taskboard_test を使い、テストのたびに中身を空にして作り直す。
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("integration")
abstract class DatabaseIntegrationTest {

    private static final String TEST_SCHEMA = "taskboard_test";

    @Autowired protected MockMvc mockMvc;

    @Autowired protected JdbcTemplate jdbc;

    protected long boardId;

    protected long labelId;

    @BeforeEach
    void resetTestSchema() {
        // 中身を消す前に、開発用のスキーマにつながっていないことを必ず確かめる
        assertThat(jdbc.queryForObject("SELECT current_schema()", String.class))
                .isEqualTo(TEST_SCHEMA);
        // 設定を間違えても開発用の表が消えないように、スキーマ名まで書く
        jdbc.execute(
                "TRUNCATE taskboard_test.task_labels, taskboard_test.tasks, taskboard_test.labels,"
                        + " taskboard_test.boards RESTART IDENTITY");
        boardId =
                insert(
                        "INSERT INTO taskboard_test.boards (name, position) VALUES ('テスト', 0)"
                                + " RETURNING id");
        labelId =
                insert(
                        "INSERT INTO taskboard_test.labels (board_id, name, color)"
                                + " VALUES (?, '会議', 'blue') RETURNING id",
                        boardId);
    }

    protected long insertTask(String status, int position, String title) {
        return insert(
                "INSERT INTO taskboard_test.tasks (board_id, status, position, title)"
                        + " VALUES (?, ?, ?, ?) RETURNING id",
                boardId,
                status,
                position,
                title);
    }

    /** カラムのタスクのタイトルを、上から順に返す */
    protected List<String> titles(String status) {
        return jdbc.queryForList(
                "SELECT title FROM taskboard_test.tasks WHERE board_id = ? AND status = ?"
                        + " ORDER BY position, id",
                String.class,
                boardId,
                status);
    }

    /** カラムのタスクの position を、小さい順に返す */
    protected List<Integer> positions(String status) {
        return jdbc.queryForList(
                "SELECT position FROM taskboard_test.tasks WHERE board_id = ? AND status = ?"
                        + " ORDER BY position, id",
                Integer.class,
                boardId,
                status);
    }

    protected int countTasks() {
        Integer count =
                jdbc.queryForObject("SELECT count(*) FROM taskboard_test.tasks", Integer.class);
        assertThat(count).isNotNull();
        return count;
    }

    private long insert(String sql, Object... args) {
        Long id = jdbc.queryForObject(sql, Long.class, args);
        assertThat(id).isNotNull();
        return id;
    }
}
