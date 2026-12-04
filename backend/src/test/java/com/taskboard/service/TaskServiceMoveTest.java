package com.taskboard.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.taskboard.dto.MoveTaskRequest;
import com.taskboard.dto.TaskResponse;
import com.taskboard.entity.Board;
import com.taskboard.entity.Task;
import com.taskboard.entity.TaskPriority;
import com.taskboard.entity.TaskStatus;
import com.taskboard.repository.BoardRepository;
import com.taskboard.repository.LabelRepository;
import com.taskboard.repository.TaskRepository;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

/** タスクの置き場所を変える（D&D：F-20・F-21）のテスト。 */
@ExtendWith(MockitoExtension.class)
class TaskServiceMoveTest {

    @Mock private BoardRepository boardRepository;

    @Mock private TaskRepository taskRepository;

    @Mock private LabelRepository labelRepository;

    private TaskService taskService;
    private Board board;

    /** 未着手：A(0)・B(1)・C(2)。作業中：D(0)・E(1) */
    private Task taskA;

    private Task taskB;
    private Task taskC;
    private Task taskD;
    private Task taskE;

    @BeforeEach
    void setUp() {
        taskService = new TaskService(boardRepository, taskRepository, labelRepository);
        board = withId(new Board("仕事", (short) 0), 1L);
        taskA = task(1L, TaskStatus.TODO, 0, "A");
        taskB =
                withId(
                        new Task(
                                board,
                                TaskStatus.TODO,
                                1,
                                "B",
                                "説明",
                                true,
                                TaskPriority.HIGH,
                                LocalDate.of(2026, 12, 10),
                                Set.of()),
                        2L);
        taskC = task(3L, TaskStatus.TODO, 2, "C");
        taskD = task(4L, TaskStatus.DOING, 0, "D");
        taskE = task(5L, TaskStatus.DOING, 1, "E");

        for (Task task : List.of(taskA, taskB, taskC, taskD, taskE)) {
            lenient()
                    .when(taskRepository.findBoardIdById(task.getId()))
                    .thenReturn(Optional.of(1L));
            lenient()
                    .when(taskRepository.findWithLabelsById(task.getId()))
                    .thenReturn(Optional.of(task));
        }
        lenient().when(boardRepository.findByIdForUpdate(1L)).thenReturn(Optional.of(board));
        lenient()
                .when(taskRepository.findAllInColumn(1L, TaskStatus.TODO))
                .thenReturn(List.of(taskA, taskB, taskC));
        lenient()
                .when(taskRepository.findAllInColumn(1L, TaskStatus.DOING))
                .thenReturn(List.of(taskD, taskE));
        lenient().when(taskRepository.findAllInColumn(1L, TaskStatus.DONE)).thenReturn(List.of());
    }

    @Test
    @DisplayName("同じカラムの中で上へ動かすと、差し込んだ位置から下が1つずつずれる（F-21）")
    void moveUpWithinColumn() {
        TaskResponse result = taskService.move(3L, new MoveTaskRequest("todo", 0));

        assertThat(result.position()).isZero();
        assertThat(positions(taskC, taskA, taskB)).containsExactly(0, 1, 2);
    }

    @Test
    @DisplayName("同じカラムの中で下へ動かすと、抜けた位置から下が1つずつ詰まる（F-21）")
    void moveDownWithinColumn() {
        taskService.move(1L, new MoveTaskRequest("todo", 2));

        assertThat(positions(taskB, taskC, taskA)).containsExactly(0, 1, 2);
    }

    @Test
    @DisplayName("別のカラムへ動かすと、移動先に差し込んで振り直し、移動元も詰める。ほかの項目は変えない（F-20）")
    void moveAcrossColumns() {
        TaskResponse result = taskService.move(2L, new MoveTaskRequest("doing", 1));

        assertThat(result.status()).isEqualTo("doing");
        assertThat(result.position()).isEqualTo(1);
        assertThat(positions(taskA, taskC)).containsExactly(0, 1);
        assertThat(positions(taskD, taskB, taskE)).containsExactly(0, 1, 2);
        assertThat(result.title()).isEqualTo("B");
        assertThat(result.description()).isEqualTo("説明");
        assertThat(result.completed()).isTrue();
        assertThat(result.priority()).isEqualTo("high");
        assertThat(result.dueDate()).isEqualTo(LocalDate.of(2026, 12, 10));
    }

    @Test
    @DisplayName("空のカラムへ動かすと、position は 0 になる（R-14）")
    void moveIntoEmptyColumn() {
        TaskResponse result = taskService.move(2L, new MoveTaskRequest("done", 0));

        assertThat(result.status()).isEqualTo("done");
        assertThat(result.position()).isZero();
        assertThat(positions(taskA, taskC)).containsExactly(0, 1);
    }

    @Test
    @DisplayName("位置が移動先の件数より大きいときは、いちばん下に置く")
    void movePutsAtBottomWhenPositionTooLarge() {
        TaskResponse result = taskService.move(2L, new MoveTaskRequest("doing", 99));

        assertThat(result.position()).isEqualTo(2);
        assertThat(positions(taskD, taskE, taskB)).containsExactly(0, 1, 2);
    }

    @Test
    @DisplayName("ボードの行をロックしてから、タスクを読み直して動かす")
    void moveLocksBoardBeforeReadingTask() {
        taskService.move(2L, new MoveTaskRequest("doing", 1));

        InOrder order = inOrder(boardRepository, taskRepository);
        order.verify(taskRepository).findBoardIdById(2L);
        order.verify(boardRepository).findByIdForUpdate(1L);
        order.verify(taskRepository).findWithLabelsById(2L);
    }

    @Test
    @DisplayName("置く位置がない・マイナスのときは断る")
    void moveRejectsMissingOrNegativePosition() {
        assertThatThrownBy(() -> taskService.move(2L, new MoveTaskRequest("doing", null)))
                .isInstanceOf(InvalidTaskInputException.class)
                .hasMessage("置く位置を指定してください");
        assertThatThrownBy(() -> taskService.move(2L, new MoveTaskRequest("doing", -1)))
                .isInstanceOf(InvalidTaskInputException.class)
                .hasMessage("置く位置の値が正しくありません");
        verify(taskRepository, never()).findBoardIdById(any());
    }

    @Test
    @DisplayName("カラムがない・決まった値でないときは断る（作成と同じ文）")
    void moveRejectsInvalidStatus() {
        assertThatThrownBy(() -> taskService.move(2L, new MoveTaskRequest(null, 0)))
                .isInstanceOf(InvalidTaskInputException.class)
                .hasMessage("カラムを選んでください");
        assertThatThrownBy(() -> taskService.move(2L, new MoveTaskRequest("archived", 0)))
                .isInstanceOf(InvalidTaskInputException.class)
                .hasMessage("カラムの値が正しくありません");
    }

    @Test
    @DisplayName("ないタスクは TaskNotFoundException")
    void moveThrowsWhenTaskMissing() {
        when(taskRepository.findBoardIdById(9999L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.move(9999L, new MoveTaskRequest("doing", 0)))
                .isInstanceOf(TaskNotFoundException.class);
    }

    @Test
    @DisplayName("ロックを待っている間にほかの人が削除していたら、TaskNotFoundException。順番は変えない")
    void moveThrowsWhenDeletedWhileWaitingForLock() {
        when(taskRepository.findWithLabelsById(2L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> taskService.move(2L, new MoveTaskRequest("doing", 0)))
                .isInstanceOf(TaskNotFoundException.class);
        assertThat(positions(taskA, taskB, taskC)).containsExactly(0, 1, 2);
        assertThat(positions(taskD, taskE)).containsExactly(0, 1);
    }

    private static List<Integer> positions(Task... tasks) {
        return List.of(tasks).stream().map(Task::getPosition).toList();
    }

    private Task task(Long id, TaskStatus status, int position, String title) {
        return withId(
                new Task(board, status, position, title, null, false, null, null, Set.of()), id);
    }

    private static <T> T withId(T entity, Long id) {
        ReflectionTestUtils.setField(entity, "id", id);
        return entity;
    }
}
