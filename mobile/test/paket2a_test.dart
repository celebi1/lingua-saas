import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lingua_mobile/core/config.dart';
import 'package:lingua_mobile/core/models.dart';
import 'package:lingua_mobile/core/theme.dart';

void main() {
  test('parseHexColor parses valid hex and falls back on invalid', () {
    expect(parseHexColor('#10B981'), const Color(0xFF10B981));
    expect(parseHexColor('ef4444'), const Color(0xFFEF4444));
    expect(parseHexColor('  #4F46E5  '), const Color(0xFF4F46E5));
    expect(parseHexColor(null), defaultSeedColor);
    expect(parseHexColor(''), defaultSeedColor);
    expect(parseHexColor('#123'), defaultSeedColor);
    expect(parseHexColor('not-a-color'), defaultSeedColor);
  });

  test('buildTheme builds light and dark themes from seed', () {
    final light = buildTheme(Brightness.light, const Color(0xFF10B981));
    final dark = buildTheme(Brightness.dark, const Color(0xFF10B981));
    expect(light.brightness, Brightness.light);
    expect(dark.brightness, Brightness.dark);
    expect(light.useMaterial3, isTrue);
  });

  test('fmtCurrency formats Turkish lira', () {
    expect(fmtCurrency(1250.5), '₺1.250,50');
    expect(fmtCurrency(0), '₺0,00');
  });

  test('Paket 2A models parse JSON cleanly', () {
    final branding = BrandingModel.fromJson({
      'tenantId': 't1',
      'name': 'Demo Akademi',
      'logoUrl': '/uploads/logo.png',
      'primaryColorHex': '#0EA5E9',
      'planName': 'Pro',
      'maxStudents': 200,
      'maxTeachers': 20,
      'monthlySmsQuota': 1000,
      'usedSmsThisMonth': 125,
      'subscriptionEndsAtUtc': '2027-01-01T00:00:00Z',
    });
    expect(branding.name, 'Demo Akademi');
    expect(branding.usedSmsThisMonth, 125);

    final summary = CashFlowSummaryModel.fromJson({
      'collectedThisMonth': 15000,
      'pendingTotal': 8000,
      'overdueTotal': 2500.5,
      'totalContracts': 12,
      'overdueInstallmentCount': 3,
      'activeStudentContracts': 10,
    });
    expect(summary.overdueTotal, 2500.5);
    expect(summary.overdueInstallmentCount, 3);

    final contract = ContractModel.fromJson({
      'id': 'c1',
      'studentId': 's1',
      'studentName': 'Ali Veli',
      'courseLabel': 'İngilizce B1',
      'totalAmount': 10000,
      'discountAmount': 1000,
      'downPayment': 2000,
      'netAmount': 9000,
      'paidTotal': 5000,
      'remainingTotal': 4000,
      'installmentCount': 2,
      'installments': [
        {
          'id': 'i2',
          'contractId': 'c1',
          'installmentNo': 2,
          'dueDateUtc': '2026-06-01T00:00:00Z',
          'amount': 4000,
          'paidAmount': 0,
          'status': 'Pending',
        },
        {
          'id': 'i1',
          'contractId': 'c1',
          'installmentNo': 1,
          'dueDateUtc': '2026-05-01T00:00:00Z',
          'amount': 3000,
          'paidAmount': 3000,
          'status': 'Paid',
        },
      ],
    });
    expect(contract.installments.first.installmentNo, 1);
    expect(contract.installments.last.status, 'Pending');

    final slot = ScheduleSlotModel.fromJson({
      'id': 'sl1',
      'classId': 'cl1',
      'className': 'B1-A',
      'teacherName': 'Ayşe Kaya',
      'roomName': '101',
      'dayOfWeek': 'Monday',
      'startTime': '09:00:00',
      'endTime': '10:30:00',
    });
    expect(slot.dayOfWeek, 'Monday');

    final makeup = MakeupLessonModel.fromJson({
      'id': 'm1',
      'studentId': 's1',
      'studentName': 'Ali Veli',
      'teacherName': 'Ayşe Kaya',
      'scheduledAtUtc': '2026-05-10T12:00:00Z',
      'durationMinutes': 45,
      'topic': 'Past Tense',
      'status': 'Scheduled',
    });
    expect(makeup.durationMinutes, 45);
  });
}
