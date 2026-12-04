package com.bone.procurement.qualification.adapter.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.bone.procurement.qualification.adapter.web.controller.CompetenceController;
import java.lang.reflect.Method;
import java.util.Arrays;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;

/** 角色权限考试 + 供应商品类认证端点契约：所有 HTTP 方法都带具名权限码。 */
class CompetenceControllerContractTest {

  @Test
  @DisplayName("所有端点都声明权限码")
  void allEndpointsDeclareAuthority() {
    for (Method m : CompetenceController.class.getDeclaredMethods()) {
      if (m.isAnnotationPresent(PostMapping.class) || m.isAnnotationPresent(GetMapping.class)) {
        PreAuthorize pa = m.getAnnotation(PreAuthorize.class);
        assertThat(pa).as("端点缺 @PreAuthorize: " + m.getName()).isNotNull();
        assertThat(pa.value()).contains("hasAuthority('procurement:");
      }
    }
  }

  @Test
  @DisplayName("写端点覆盖考试与品类认证两类操作")
  void writeEndpointsCoverCompetenceAndCert() {
    long writeCount =
        Arrays.stream(CompetenceController.class.getDeclaredMethods())
            .filter(m -> m.isAnnotationPresent(PostMapping.class))
            .count();
    assertThat(writeCount).isGreaterThanOrEqualTo(6L);
  }
}
