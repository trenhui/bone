package com.bone.aiintegration.domain.service;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * 出站 SSRF 防护基线（领域策略，唯一真源）：拒绝非 http(s)、缺 host、userinfo 混淆，以及命中内网 / 云元数据 / 回环地址的 endpoint。
 *
 * <p>endpoint 由编排节点传入，属不可信输入。只在字符串层拒 {@code localhost} 不足以挡住 {@code 127.0.0.1}、{@code
 * 10.0.0.1}、{@code ::1} 或解析到内网的域名，因此这里把判定下推到 <b>解析后的 IP</b>，并对任一解析结果命中保留网段即拒 （fail-closed，防 DNS
 * 轮询时挑一个公网 IP 绕过）。
 *
 * <p>应用层 {@code IntegrationApplicationService} 与基础设施 {@code HttpExternalSystemAdapter} 共用本判定：即使消费方
 * {@code @Bean} 覆盖 {@code ExternalSystemPort}，平台仍会在应用层强制拦截。DNS rebinding 与 L4 egress 隔离需网络策略兜底
 * （L4，另行审批），本类不声称替代网络层防护。
 */
public final class SsrfGuard {

  /** 主机解析端口：返回域名解析到的 IP 字面量；生产用 JDK，测试可注入确定性实现。 */
  @FunctionalInterface
  public interface HostResolver {
    List<String> resolve(String host);
  }

  private static final HostResolver JDK_RESOLVER =
      host -> {
        InetAddress[] addresses;
        try {
          addresses = InetAddress.getAllByName(host);
        } catch (UnknownHostException e) {
          throw new IllegalArgumentException("主机解析失败: " + host, e);
        }
        List<String> ips = new ArrayList<>(addresses.length);
        for (InetAddress address : addresses) {
          ips.add(address.getHostAddress());
        }
        return ips;
      };

  /** 判为不可出站的 IPv4 网段（含回环、私网、CGNAT、链路本地、云元数据与保留地址）。 */
  private static final String[] BLOCKED_V4_CIDRS = {
    "0.0.0.0/8",
    "10.0.0.0/8",
    "100.64.0.0/10",
    "127.0.0.0/8",
    "169.254.0.0/16",
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.0.2.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "198.51.100.0/24",
    "203.0.113.0/24",
    "224.0.0.0/4",
    "240.0.0.0/4"
  };

  private SsrfGuard() {}

  /** 使用 JDK DNS 解析校验出站 endpoint；非法直接抛 {@link IllegalArgumentException}。 */
  public static void validate(String endpoint) {
    validate(endpoint, JDK_RESOLVER);
  }

  /** 可注入解析器的校验入口（供单测钉死解析到内网 / 解析失败场景）。 */
  public static void validate(String endpoint, HostResolver resolver) {
    if (endpoint == null || endpoint.isBlank()) {
      throw new IllegalArgumentException("集成 endpoint 不可为空");
    }
    URI parsed;
    try {
      parsed = URI.create(endpoint);
    } catch (IllegalArgumentException e) {
      throw new IllegalArgumentException("集成 endpoint 非法 URI: " + endpoint, e);
    }
    String scheme = parsed.getScheme();
    if (scheme == null || !(scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))) {
      throw new IllegalArgumentException("集成 endpoint 仅允许 http/https: " + endpoint);
    }
    if (parsed.getRawUserInfo() != null && !parsed.getRawUserInfo().isBlank()) {
      throw new IllegalArgumentException("集成 endpoint 不允许 userinfo: " + endpoint);
    }
    String host = parsed.getHost();
    if (host == null || host.isBlank()) {
      throw new IllegalArgumentException("集成 endpoint 缺少 host: " + endpoint);
    }
    String normalized = host.toLowerCase(Locale.ROOT);
    if (normalized.equals("localhost")
        || normalized.endsWith(".localhost")
        || normalized.endsWith(".internal")
        || normalized.endsWith(".svc")
        || normalized.endsWith(".cluster.local")) {
      throw new IllegalArgumentException("集成 endpoint 命中内网保留主机名，拒绝出站: " + endpoint);
    }

    List<String> ips;
    if (isIpLiteral(normalized)) {
      ips = List.of(stripBrackets(normalized));
    } else {
      try {
        ips = resolver.resolve(normalized);
      } catch (RuntimeException e) {
        throw new IllegalArgumentException("集成 endpoint 主机解析失败（fail-closed）: " + endpoint, e);
      }
      if (ips == null || ips.isEmpty()) {
        throw new IllegalArgumentException("集成 endpoint 未解析到 IP（fail-closed）: " + endpoint);
      }
    }
    for (String ip : ips) {
      if (isBlockedIp(ip)) {
        throw new IllegalArgumentException("集成 endpoint 命中内网/元数据地址，拒绝出站: " + endpoint);
      }
    }
  }

  private static boolean isIpLiteral(String host) {
    String h = stripBrackets(host);
    return h.contains(":")
        || (h.chars().filter(c -> c == '.').count() == 3 && h.matches("[0-9.]+"));
  }

  private static String stripBrackets(String host) {
    return host.startsWith("[") && host.endsWith("]") ? host.substring(1, host.length() - 1) : host;
  }

  private static boolean isBlockedIp(String value) {
    String ip = stripBrackets(value.trim().toLowerCase(Locale.ROOT));
    if (ip.startsWith("::ffff:")) {
      return isBlockedIpv4(ip.substring("::ffff:".length()));
    }
    if (ip.contains(":")) {
      return isBlockedIpv6(ip);
    }
    return isBlockedIpv4(ip);
  }

  private static boolean isBlockedIpv6(String ip) {
    if (ip.equals("::") || ip.equals("::1")) {
      return true;
    }
    if (ip.startsWith("fc") || ip.startsWith("fd")) {
      return true;
    }
    if (ip.startsWith("fe8")
        || ip.startsWith("fe9")
        || ip.startsWith("fea")
        || ip.startsWith("feb")) {
      return true;
    }
    return ip.startsWith("ff");
  }

  private static boolean isBlockedIpv4(String ip) {
    String[] parts = ip.split("\\.", -1);
    if (parts.length != 4) {
      return true;
    }
    long[] octets = new long[4];
    for (int i = 0; i < 4; i++) {
      try {
        octets[i] = Long.parseLong(parts[i]);
      } catch (NumberFormatException e) {
        return true;
      }
      if (octets[i] < 0 || octets[i] > 255) {
        return true;
      }
    }
    long address = (octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3];
    for (String cidr : BLOCKED_V4_CIDRS) {
      if (inCidr(address, cidr)) {
        return true;
      }
    }
    return false;
  }

  private static boolean inCidr(long address, String cidr) {
    String[] parts = cidr.split("/");
    long base = 0L;
    String[] octets = parts[0].split("\\.");
    for (String octet : octets) {
      base = (base << 8) | Long.parseLong(octet);
    }
    int bits = Integer.parseInt(parts[1]);
    long mask = bits == 0 ? 0L : (0xFFFFFFFFL << (32 - bits)) & 0xFFFFFFFFL;
    return (address & mask) == (base & mask);
  }
}
