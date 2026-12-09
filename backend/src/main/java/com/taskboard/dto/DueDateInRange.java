package com.taskboard.dto;

import jakarta.validation.Constraint;
import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import jakarta.validation.Payload;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.time.LocalDate;

/**
 * 期限に選べる日付の範囲（1900-01-01〜9999-12-31）。PostgreSQL の DATE や画面の日付入力が扱えない極端な年を防ぐ。
 * null は「期限なし」なので通す。日付の範囲を調べる決まりは Bean Validation にないので、ここで作る。
 */
@Documented
@Target(ElementType.FIELD)
@Retention(RetentionPolicy.RUNTIME)
@Constraint(validatedBy = DueDateInRange.Validator.class)
public @interface DueDateInRange {

    String message() default "期限の日付が正しくありません";

    Class<?>[] groups() default {};

    Class<? extends Payload>[] payload() default {};

    class Validator implements ConstraintValidator<DueDateInRange, LocalDate> {

        private static final LocalDate MIN = LocalDate.of(1900, 1, 1);
        private static final LocalDate MAX = LocalDate.of(9999, 12, 31);

        @Override
        public boolean isValid(LocalDate value, ConstraintValidatorContext context) {
            return value == null || !(value.isBefore(MIN) || value.isAfter(MAX));
        }
    }
}
