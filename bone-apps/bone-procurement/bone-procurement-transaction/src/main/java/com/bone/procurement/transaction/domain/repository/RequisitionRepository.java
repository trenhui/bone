package com.bone.procurement.transaction.domain.repository;

import com.bone.core.model.PageResult;
import com.bone.metadata.sdk.Repository;
import com.bone.metadata.sdk.query.criteria.Criteria;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionStatus;
import java.util.List;
import java.util.Optional;

/** 请购单写侧仓储。查询只返回聚合根/标量，符合 ArchUnit E-4.1。 */
public interface RequisitionRepository extends Repository<Requisition, Long> {

  default Optional<Requisition> findByNo(Long tenantId, String prNo) {
    List<Requisition> list =
        findByCriteria(
            Criteria.<Requisition>create()
                .entityClass(Requisition.class)
                .eq("tenantId", tenantId)
                .eq("prNo", prNo));
    return list.stream().findFirst();
  }

  default boolean hasNo(Long tenantId, String prNo) {
    return findByNo(tenantId, prNo).isPresent();
  }

  default long countByNo(Long tenantId, String prNo) {
    return countByCriteria(
        Criteria.<Requisition>create()
            .entityClass(Requisition.class)
            .eq("tenantId", tenantId)
            .eq("prNo", prNo));
  }

  /** 请购列表分页：按租户锚定，可选状态过滤，按创建时间倒序。 */
  default PageResult<Requisition> findPage(Long tenantId, String status, int page, int size) {
    Criteria<Requisition> criteria =
        Criteria.<Requisition>create()
            .entityClass(Requisition.class)
            .eq("tenantId", tenantId)
            .eq(status != null && !status.isBlank(), Requisition::getStatus, status)
            .orderByDesc("createdAt")
            .page(page, size);
    return pageByCriteria(criteria);
  }

  /** 我提交的：按请购人锚定，可选状态过滤。 */
  default PageResult<Requisition> findPageByRequester(
      Long tenantId, Long requesterId, String status, int page, int size) {
    Criteria<Requisition> criteria =
        Criteria.<Requisition>create()
            .entityClass(Requisition.class)
            .eq("tenantId", tenantId)
            .eq("requesterId", requesterId)
            .eq(status != null && !status.isBlank(), Requisition::getStatus, status)
            .orderByDesc("createdAt")
            .page(page, size);
    return pageByCriteria(criteria);
  }

  /** 待我审批的：SUBMITTED 且请购人不是本人（四眼原则）。 */
  default PageResult<Requisition> findPagePendingApproval(
      Long tenantId, Long approverId, int page, int size) {
    Criteria<Requisition> criteria =
        Criteria.<Requisition>create()
            .entityClass(Requisition.class)
            .eq("tenantId", tenantId)
            .eq("status", RequisitionStatus.SUBMITTED.name())
            .ne("requesterId", approverId)
            .orderByDesc("createdAt")
            .page(page, size);
    return pageByCriteria(criteria);
  }

  /** 按采购员归集需求（含终态，服务层过滤），用于主管批量转单。 */
  default List<Requisition> findByBuyer(Long tenantId, Long buyerId) {
    return findByCriteria(
        Criteria.<Requisition>create()
            .entityClass(Requisition.class)
            .eq("tenantId", tenantId)
            .eq("buyerId", buyerId));
  }

  /** 我处理过的：审批人等于本人。 */
  default PageResult<Requisition> findPageApprovedBy(
      Long tenantId, Long approverId, int page, int size) {
    Criteria<Requisition> criteria =
        Criteria.<Requisition>create()
            .entityClass(Requisition.class)
            .eq("tenantId", tenantId)
            .eq("approvedBy", approverId)
            .orderByDesc("approvedAt")
            .page(page, size);
    return pageByCriteria(criteria);
  }
}
