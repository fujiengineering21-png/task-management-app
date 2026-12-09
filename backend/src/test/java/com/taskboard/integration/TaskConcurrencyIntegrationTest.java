package com.taskboard.integration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;

/** 同時に操作されても、200件の上限と順番が守られることを確かめる */
class TaskConcurrencyIntegrationTest extends DatabaseIntegrationTest {

    /** 返事を待つ上限。ロックが解けないままでも、テストが止まらないようにする */
    private static final int WAIT_SECONDS = 12;

    @Autowired private DataSource dataSource;

    @Test
    @DisplayName("件数を数える前にボードをロックする：順番を待った作成は、増えたあとの件数を見て断る（R-29）")
    void createCountsAfterTakingBoardLock() throws Exception {
        insertTodoTasks(199);

        try (ExecutorService executor = Executors.newSingleThreadExecutor()) {
            Future<MockHttpServletResponse> waiting;
            try (Connection holder = lockBoard()) {
                waiting = executor.submit(() -> create("201件目になるはずの作成"));
                awaitLockWaiter();
                insertTaskOn(holder, 199, "先に入った200件目");
                holder.commit();
            }

            assertThat(waiting.get(WAIT_SECONDS, TimeUnit.SECONDS).getStatus()).isEqualTo(409);
        }
        assertThat(countTasks()).isEqualTo(200);
    }

    @Test
    @DisplayName("199件のボードに2つ同時に作ると、1つだけ作れて、上限の200件を超えない")
    void simultaneousCreatesCannotExceedLimit() throws Exception {
        insertTodoTasks(199);

        assertThat(createSimultaneously(2)).containsExactlyInAnyOrder(201, 409);
        assertThat(countTasks()).isEqualTo(200);
    }

    @Test
    @DisplayName("同じカラムに同時に作っても、順番（position）は重ならない")
    void simultaneousCreatesGetDifferentPositions() throws Exception {
        assertThat(createSimultaneously(5)).containsOnly(201);

        assertThat(positions("todo")).containsExactly(0, 1, 2, 3, 4);
    }

    @Test
    @DisplayName("ロックが5秒待っても空かなければ、503 と BUSY を返し、何も保存しない")
    void createGivesUpAfterWaitingForLock() throws Exception {
        try (ExecutorService executor = Executors.newSingleThreadExecutor();
                Connection holder = lockBoard()) {
            long started = System.nanoTime();
            Future<MockHttpServletResponse> waiting = executor.submit(() -> create("待たされる作成"));
            MockHttpServletResponse response;
            try {
                response = waiting.get(WAIT_SECONDS, TimeUnit.SECONDS);
            } finally {
                holder.rollback();
            }

            assertThat(Duration.ofNanos(System.nanoTime() - started))
                    .isGreaterThanOrEqualTo(Duration.ofSeconds(4));
            assertThat(response.getStatus()).isEqualTo(503);
            assertThat(response.getContentAsString(StandardCharsets.UTF_8))
                    .contains("\"code\":\"BUSY\"");
        }
        assertThat(countTasks()).isZero();
    }

    private MockHttpServletResponse create(String title) throws Exception {
        return mockMvc.perform(
                        post("/api/boards/{boardId}/tasks", boardId)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"title\":\"" + title + "\",\"status\":\"todo\"}"))
                .andReturn()
                .getResponse();
    }

    /** 合図で一斉に作り始めて、返ってきた状態コードを集める */
    private List<Integer> createSimultaneously(int count) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newFixedThreadPool(count)) {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                Callable<Integer> task =
                        () -> {
                            assertThat(start.await(WAIT_SECONDS, TimeUnit.SECONDS)).isTrue();
                            return create("同時の作成").getStatus();
                        };
                results.add(executor.submit(task));
            }
            start.countDown();
            List<Integer> statuses = new ArrayList<>();
            for (Future<Integer> result : results) {
                statuses.add(result.get(WAIT_SECONDS, TimeUnit.SECONDS));
            }
            return statuses;
        }
    }

    private void insertTodoTasks(int count) {
        jdbc.update(
                "INSERT INTO taskboard_test.tasks (board_id, status, position, title)"
                        + " SELECT ?, 'todo', n, 'タスク' FROM generate_series(0, ?) AS n",
                boardId,
                count - 1);
    }

    /** アプリの外の接続で、ボードの行をロックしたままにする。閉じると取り消される */
    private Connection lockBoard() throws SQLException {
        Connection connection = dataSource.getConnection();
        connection.setAutoCommit(false);
        try (PreparedStatement statement =
                connection.prepareStatement(
                        "SELECT id FROM taskboard_test.boards WHERE id = ? FOR UPDATE")) {
            statement.setLong(1, boardId);
            statement.execute();
        }
        return connection;
    }

    private void insertTaskOn(Connection connection, int position, String title)
            throws SQLException {
        try (PreparedStatement statement =
                connection.prepareStatement(
                        "INSERT INTO taskboard_test.tasks (board_id, status, position, title)"
                                + " VALUES (?, 'todo', ?, ?)")) {
            statement.setLong(1, boardId);
            statement.setInt(2, position);
            statement.setString(3, title);
            statement.executeUpdate();
        }
    }

    /** ほかの接続が、ボードのロックの順番待ちに入るまで待つ */
    private void awaitLockWaiter() throws InterruptedException {
        long deadline = System.nanoTime() + Duration.ofSeconds(WAIT_SECONDS).toNanos();
        while (!isSomeoneWaitingForBoardLock()) {
            assertThat(System.nanoTime()).as("作成が、ボードのロックを待たなかった").isLessThan(deadline);
            Thread.sleep(20);
        }
    }

    private boolean isSomeoneWaitingForBoardLock() {
        Boolean waiting =
                jdbc.queryForObject(
                        "SELECT count(*) > 0 FROM pg_stat_activity"
                                + " WHERE datname = current_database() AND wait_event_type = 'Lock'"
                                + " AND query ILIKE '%taskboard_test.boards%'",
                        Boolean.class);
        return Boolean.TRUE.equals(waiting);
    }
}
