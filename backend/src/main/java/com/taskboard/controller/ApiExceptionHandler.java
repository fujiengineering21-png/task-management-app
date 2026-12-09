package com.taskboard.controller;

import com.taskboard.dto.ApiError;
import com.taskboard.dto.ApiResponse;
import com.taskboard.service.BoardNotFoundException;
import com.taskboard.service.InvalidTaskInputException;
import com.taskboard.service.TaskLimitExceededException;
import com.taskboard.service.TaskNotFoundException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.TypeMismatchException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * エラーを、共通の包み（success=false）と日本語のメッセージに変える（N-17）。
 * 画面には SQL やプログラムの内部情報を出さず、予想外のエラーの詳しい内容はログにだけ残す。
 *
 * <p>Spring の標準の例外（ない URL・使えないメソッド・読み取れない中身など）は、親クラスの
 * {@link ResponseEntityExceptionHandler} が受け持つので、返す中身だけをここで差し替える。
 * 画面を閉じたなどで接続が切れたときは、親クラスが何も返さない。
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(TaskNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleTaskNotFound(TaskNotFoundException ex) {
        return failure(HttpStatus.NOT_FOUND, new ApiError("TASK_NOT_FOUND", "タスクが見つかりません"));
    }

    @ExceptionHandler(BoardNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleBoardNotFound(BoardNotFoundException ex) {
        return failure(HttpStatus.NOT_FOUND, new ApiError("BOARD_NOT_FOUND", "ボードが見つかりません"));
    }

    /** データベースを見て分かる間違い（そのボードにないラベル）。メッセージは決まった日本語の文だけ。 */
    @ExceptionHandler(InvalidTaskInputException.class)
    public ResponseEntity<ApiResponse<Void>> handleInvalidInput(InvalidTaskInputException ex) {
        return failure(HttpStatus.BAD_REQUEST, validationError(ex.getMessage()));
    }

    /** ボードのタスクが上限（R-29）に達しているとき。 */
    @ExceptionHandler(TaskLimitExceededException.class)
    public ResponseEntity<ApiResponse<Void>> handleTaskLimit(TaskLimitExceededException ex) {
        return failure(HttpStatus.CONFLICT, new ApiError("TASK_LIMIT_REACHED", "これ以上タスクを作成できません"));
    }

    /** 同じボードへの作成が重なり、ロックを待ちきれなかったとき。やり直せば通るので 503 にする。 */
    @ExceptionHandler(PessimisticLockingFailureException.class)
    public ResponseEntity<ApiResponse<Void>> handleLockTimeout(
            PessimisticLockingFailureException ex) {
        log.warn("ロックを待ちきれませんでした: {}", ex.getMessage());
        return failure(
                HttpStatus.SERVICE_UNAVAILABLE,
                new ApiError("BUSY", "混み合っています。少し待ってからもう一度お試しください"));
    }

    /** 予想外のエラー。500 にして、詳しい内容はログにだけ残す。 */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleUnexpected(Exception ex) {
        log.error("予想外のエラーが起きました", ex);
        return failure(
                HttpStatus.INTERNAL_SERVER_ERROR, errorFor(HttpStatus.INTERNAL_SERVER_ERROR));
    }

    /** 届いた中身のチェックに通らなかったとき（タイトルが空など）。順番に調べているので、最初の1つの文を返す。 */
    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        String message = ex.getBindingResult().getAllErrors().getFirst().getDefaultMessage();
        return respond(ex, validationError(message), headers, status, request);
    }

    /** 中身が空・壊れた JSON・日付の形が違うなど、読み取れないとき。 */
    @Override
    protected ResponseEntity<Object> handleHttpMessageNotReadable(
            HttpMessageNotReadableException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        ApiError error = new ApiError("INVALID_BODY", "送られた内容の形が正しくありません");
        return respond(ex, error, headers, status, request);
    }

    /** URL の番号が数字でないとき（例：/api/tasks/abc）。ほかの型の変換の失敗は、プログラム側の間違いなので 500。 */
    @Override
    protected ResponseEntity<Object> handleTypeMismatch(
            TypeMismatchException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        if (ex instanceof MethodArgumentTypeMismatchException) {
            ApiError error = new ApiError("INVALID_ID", "番号の形が正しくありません");
            return respond(ex, error, headers, status, request);
        }
        return handleExceptionInternal(
                ex, null, headers, HttpStatus.INTERNAL_SERVER_ERROR, request);
    }

    /**
     * 上の3つ以外の Spring の標準の例外は、すべてここを通る。ない URL（404）や使えないメソッド（405）は、
     * Spring が決めた番号のまま返す。Spring が用意する本文は使わず、共通の包みにする。
     */
    @Override
    protected ResponseEntity<Object> handleExceptionInternal(
            Exception ex,
            Object body,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        if (status.is5xxServerError()) {
            log.error("サーバー側でエラーが起きました", ex);
        }
        return respond(ex, errorFor(status), headers, status, request);
    }

    private ResponseEntity<Object> respond(
            Exception ex,
            ApiError error,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        return super.handleExceptionInternal(
                ex, ApiResponse.fail(error), allowHeaderOnly(headers), status, request);
    }

    private static ApiError validationError(String message) {
        return new ApiError("VALIDATION_ERROR", message);
    }

    private static ApiError errorFor(HttpStatusCode status) {
        return switch (status.value()) {
            case 404 -> new ApiError("NOT_FOUND", "指定された URL は見つかりません");
            case 405 -> new ApiError("METHOD_NOT_ALLOWED", "この URL では使えない操作です");
            default ->
                    status.is4xxClientError()
                            ? new ApiError("BAD_REQUEST", "リクエストの形が正しくありません")
                            : new ApiError("INTERNAL_ERROR", "サーバーでエラーが起きました");
        };
    }

    /** Spring が用意したヘッダーのうち、使えるメソッドを知らせる Allow だけを通す（405 のとき）。 */
    private static HttpHeaders allowHeaderOnly(HttpHeaders source) {
        HttpHeaders headers = new HttpHeaders();
        if (!source.getAllow().isEmpty()) {
            headers.setAllow(source.getAllow());
        }
        return headers;
    }

    private static ResponseEntity<ApiResponse<Void>> failure(HttpStatus status, ApiError error) {
        return ResponseEntity.status(status).body(ApiResponse.fail(error));
    }
}
