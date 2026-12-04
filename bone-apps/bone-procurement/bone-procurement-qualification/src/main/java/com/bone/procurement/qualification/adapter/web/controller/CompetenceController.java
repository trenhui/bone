package com.bone.procurement.qualification.adapter.web.controller;

import com.bone.core.model.ApiResponse;
import com.bone.procurement.qualification.application.CompetenceApplicationService;
import com.bone.procurement.qualification.application.SupplierCategoryCertApplicationService;
import com.bone.procurement.qualification.domain.model.qualification.ExamAttempt;
import com.bone.procurement.qualification.domain.model.qualification.PermissionExam;
import com.bone.procurement.qualification.domain.model.qualification.SupplierCategoryCert;
import jakarta.validation.Valid;
import java.util.Date;
import java.util.List;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 平台通用能力：角色权限考试 + 供应商跨品类供货认证。 */
@RestController
@RequestMapping("/api/v1/procurement")
public class CompetenceController {

  private final CompetenceApplicationService competenceService;
  private final SupplierCategoryCertApplicationService certService;

  public CompetenceController(
      CompetenceApplicationService competenceService,
      SupplierCategoryCertApplicationService certService) {
    this.competenceService = competenceService;
    this.certService = certService;
  }

  // ---------- 角色权限考试 ----------

  @PostMapping("/permission-exams")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<Long> createExam(@Valid @RequestBody CreateExamRequest request) {
    return ApiResponse.success(
        competenceService.createExam(
            request.tenantId(),
            request.examNo(),
            request.roleKey(),
            request.categoryId(),
            request.title(),
            request.questionsJson(),
            request.passScore()));
  }

  @PostMapping("/permission-exams/{no}/publish")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<PermissionExam> publishExam(
      @PathVariable("no") String no, @Valid @RequestBody TenantRequest request) {
    return ApiResponse.success(competenceService.publishExam(request.tenantId(), no));
  }

  @PostMapping("/permission-exams/{no}/archive")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<PermissionExam> archiveExam(
      @PathVariable("no") String no, @Valid @RequestBody TenantRequest request) {
    return ApiResponse.success(competenceService.archiveExam(request.tenantId(), no));
  }

  @GetMapping("/permission-exams/{no}")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<PermissionExam> findExam(
      @PathVariable("no") String no, @RequestParam("tenantId") Long tenantId) {
    return ApiResponse.success(competenceService.findExam(tenantId, no));
  }

  @GetMapping("/permission-exams/published")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<List<PermissionExam>> listPublishedExams(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam("roleKey") String roleKey,
      @RequestParam(value = "categoryId", required = false) String categoryId) {
    return ApiResponse.success(competenceService.listPublishedExams(tenantId, roleKey, categoryId));
  }

  @PostMapping("/exam-attempts")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<ExamAttempt> submitAttempt(@Valid @RequestBody SubmitAttemptRequest request) {
    return ApiResponse.success(
        competenceService.submitAttempt(
            request.tenantId(),
            request.attemptNo(),
            request.examNo(),
            request.userId(),
            request.answersJson()));
  }

  @GetMapping("/exam-attempts")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<List<ExamAttempt>> listAttempts(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam("userId") Long userId,
      @RequestParam("examNo") String examNo) {
    return ApiResponse.success(competenceService.listAttempts(tenantId, userId, examNo));
  }

  @GetMapping("/competence/qualified")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<Boolean> isQualified(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam("userId") Long userId,
      @RequestParam("roleKey") String roleKey,
      @RequestParam(value = "categoryId", required = false) String categoryId) {
    return ApiResponse.success(
        competenceService.isQualified(tenantId, userId, roleKey, categoryId));
  }

  // ---------- 供应商跨品类供货认证 ----------

  @PostMapping("/supplier-category-certs")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<Long> issueCert(@Valid @RequestBody IssueCertRequest request) {
    return ApiResponse.success(
        certService.issue(
            request.tenantId(),
            request.supplierId(),
            request.categoryId(),
            request.certNo(),
            request.issuedAt(),
            request.expiresAt()));
  }

  @PostMapping("/supplier-category-certs/renew")
  @PreAuthorize("hasAuthority('procurement:qualification:write')")
  public ApiResponse<SupplierCategoryCert> renewCert(@Valid @RequestBody RenewCertRequest request) {
    return ApiResponse.success(
        certService.renew(
            request.tenantId(), request.supplierId(), request.categoryId(), request.expiresAt()));
  }

  @GetMapping("/supplier-category-certs")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<List<SupplierCategoryCert>> listCerts(
      @RequestParam("tenantId") Long tenantId, @RequestParam("supplierId") String supplierId) {
    return ApiResponse.success(certService.listBySupplier(tenantId, supplierId));
  }

  @GetMapping("/supplier-category-certs/check")
  @PreAuthorize("hasAuthority('procurement:qualification:read')")
  public ApiResponse<Boolean> checkCert(
      @RequestParam("tenantId") Long tenantId,
      @RequestParam("supplierId") String supplierId,
      @RequestParam("categoryId") String categoryId) {
    return ApiResponse.success(certService.isCertified(tenantId, supplierId, categoryId));
  }

  public record CreateExamRequest(
      Long tenantId,
      String examNo,
      String roleKey,
      String categoryId,
      String title,
      String questionsJson,
      Integer passScore) {}

  public record SubmitAttemptRequest(
      Long tenantId, String attemptNo, String examNo, Long userId, String answersJson) {}

  public record IssueCertRequest(
      Long tenantId,
      String supplierId,
      String categoryId,
      String certNo,
      Date issuedAt,
      Date expiresAt) {}

  public record RenewCertRequest(
      Long tenantId, String supplierId, String categoryId, Date expiresAt) {}

  public record TenantRequest(Long tenantId) {}
}
