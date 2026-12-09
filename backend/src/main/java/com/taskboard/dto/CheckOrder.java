package com.taskboard.dto;

/**
 * 入力チェックの段（API設計 3.4・3.8）。Bean Validation は、そのままでは調べる順番が決まっていない。
 * 受け取るクラスに {@code @GroupSequence} で順番を書くと、上から1段ずつ調べて、引っかかった段で止まるので、
 * 返るエラーがいつも同じ1つになる。入口では、ふつうの {@code @Valid} を付ければこの順番で調べる。
 */
public final class CheckOrder {

    public interface TitleRequired {}

    public interface TitleCharacters {}

    public interface TitleLength {}

    public interface DescriptionLength {}

    public interface DescriptionCharacters {}

    public interface StatusRequired {}

    public interface StatusValue {}

    public interface PriorityValue {}

    public interface DueDateRange {}

    public interface Labels {}

    public interface PositionRequired {}

    public interface PositionValue {}

    private CheckOrder() {}
}
