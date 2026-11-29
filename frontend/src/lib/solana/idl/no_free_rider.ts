/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/no_free_rider.json`.
 */
export type NoFreeRider = {
  "address": "2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK",
  "metadata": {
    "name": "noFreeRider",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "No Free Rider Zone: team project deposit escrow"
  },
  "instructions": [
    {
      "name": "cancelProject",
      "discriminator": [
        104,
        149,
        3,
        136,
        160,
        3,
        13,
        132
      ],
      "accounts": [
        {
          "name": "caller",
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "claimSettlement",
      "discriminator": [
        85,
        208,
        73,
        229,
        143,
        98,
        83,
        212
      ],
      "accounts": [
        {
          "name": "member",
          "writable": true,
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "createProject",
      "discriminator": [
        148,
        219,
        181,
        42,
        221,
        114,
        145,
        190
      ],
      "accounts": [
        {
          "name": "leader",
          "writable": true,
          "signer": true
        },
        {
          "name": "project",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  114,
                  111,
                  106,
                  101,
                  99,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "leader"
              },
              {
                "kind": "arg",
                "path": "projectId"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "projectId",
          "type": "u64"
        },
        {
          "name": "metaHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        },
        {
          "name": "depositLamports",
          "type": "u64"
        },
        {
          "name": "teamSize",
          "type": "u8"
        },
        {
          "name": "depositDeadline",
          "type": "i64"
        },
        {
          "name": "deadline",
          "type": "i64"
        },
        {
          "name": "cleanupPeriod",
          "type": "i64"
        }
      ]
    },
    {
      "name": "createTask",
      "discriminator": [
        194,
        80,
        6,
        180,
        232,
        127,
        48,
        171
      ],
      "accounts": [
        {
          "name": "author",
          "writable": true,
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        },
        {
          "name": "task",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  97,
                  115,
                  107
                ]
              },
              {
                "kind": "account",
                "path": "project"
              },
              {
                "kind": "account",
                "path": "project.taskCount",
                "account": "project"
              }
            ]
          }
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "assignee",
          "type": "pubkey"
        },
        {
          "name": "points",
          "type": "u16"
        },
        {
          "name": "contentHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "endWorkPeriod",
      "discriminator": [
        229,
        236,
        54,
        90,
        35,
        13,
        196,
        115
      ],
      "accounts": [
        {
          "name": "caller",
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "joinProject",
      "discriminator": [
        225,
        174,
        255,
        217,
        97,
        248,
        128,
        35
      ],
      "accounts": [
        {
          "name": "member",
          "writable": true,
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": []
    },
    {
      "name": "lockMembers",
      "discriminator": [
        137,
        119,
        198,
        195,
        213,
        232,
        251,
        99
      ],
      "accounts": [
        {
          "name": "leader",
          "signer": true,
          "relations": [
            "project"
          ]
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "proposeAgreement",
      "discriminator": [
        225,
        187,
        165,
        37,
        49,
        191,
        189,
        11
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "agreementHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "removeTask",
      "discriminator": [
        129,
        98,
        0,
        238,
        73,
        182,
        74,
        3
      ],
      "accounts": [
        {
          "name": "author",
          "signer": true
        },
        {
          "name": "project",
          "writable": true,
          "relations": [
            "task"
          ]
        },
        {
          "name": "task",
          "writable": true
        },
        {
          "name": "payer",
          "writable": true,
          "relations": [
            "task"
          ]
        }
      ],
      "args": []
    },
    {
      "name": "requestChanges",
      "discriminator": [
        136,
        84,
        241,
        1,
        189,
        89,
        226,
        187
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "reviewTask",
      "discriminator": [
        173,
        229,
        205,
        226,
        173,
        54,
        171,
        63
      ],
      "accounts": [
        {
          "name": "reviewer",
          "signer": true
        },
        {
          "name": "project",
          "writable": true,
          "relations": [
            "task"
          ]
        },
        {
          "name": "task",
          "writable": true
        },
        {
          "name": "assignee",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "approve",
          "type": "bool"
        }
      ]
    },
    {
      "name": "settleProject",
      "discriminator": [
        34,
        200,
        181,
        57,
        167,
        229,
        53,
        22
      ],
      "accounts": [
        {
          "name": "caller",
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "signAgreement",
      "discriminator": [
        113,
        163,
        162,
        101,
        44,
        101,
        65,
        204
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "agreementHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "submitTask",
      "discriminator": [
        148,
        183,
        26,
        116,
        107,
        213,
        118,
        213
      ],
      "accounts": [
        {
          "name": "assignee",
          "signer": true,
          "relations": [
            "task"
          ]
        },
        {
          "name": "project",
          "relations": [
            "task"
          ]
        },
        {
          "name": "task",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "submissionHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "takeOverTask",
      "discriminator": [
        87,
        174,
        194,
        136,
        136,
        14,
        150,
        6
      ],
      "accounts": [
        {
          "name": "member",
          "signer": true
        },
        {
          "name": "project",
          "relations": [
            "task"
          ]
        },
        {
          "name": "task",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "updateTask",
      "discriminator": [
        100,
        51,
        124,
        168,
        211,
        208,
        42,
        228
      ],
      "accounts": [
        {
          "name": "author",
          "signer": true
        },
        {
          "name": "project",
          "writable": true,
          "relations": [
            "task"
          ]
        },
        {
          "name": "task",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "assignee",
          "type": "pubkey"
        },
        {
          "name": "points",
          "type": "u16"
        },
        {
          "name": "contentHash",
          "type": {
            "array": [
              "u8",
              32
            ]
          }
        }
      ]
    },
    {
      "name": "withdrawDeposit",
      "discriminator": [
        197,
        59,
        182,
        208,
        73,
        187,
        119,
        25
      ],
      "accounts": [
        {
          "name": "member",
          "writable": true,
          "signer": true
        },
        {
          "name": "project",
          "writable": true
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "project",
      "discriminator": [
        205,
        168,
        189,
        202,
        181,
        247,
        142,
        19
      ]
    },
    {
      "name": "task",
      "discriminator": [
        79,
        34,
        229,
        55,
        88,
        90,
        55,
        84
      ]
    }
  ],
  "events": [
    {
      "name": "agreementProposed",
      "discriminator": [
        223,
        233,
        107,
        85,
        28,
        89,
        104,
        9
      ]
    },
    {
      "name": "agreementSigned",
      "discriminator": [
        39,
        40,
        241,
        112,
        64,
        221,
        219,
        203
      ]
    },
    {
      "name": "changesRequested",
      "discriminator": [
        134,
        181,
        141,
        117,
        63,
        228,
        52,
        168
      ]
    },
    {
      "name": "cleanupStarted",
      "discriminator": [
        209,
        223,
        237,
        247,
        125,
        20,
        33,
        59
      ]
    },
    {
      "name": "depositWithdrawn",
      "discriminator": [
        152,
        139,
        194,
        204,
        237,
        235,
        26,
        134
      ]
    },
    {
      "name": "memberJoined",
      "discriminator": [
        156,
        199,
        149,
        88,
        193,
        203,
        191,
        210
      ]
    },
    {
      "name": "membersLocked",
      "discriminator": [
        210,
        233,
        210,
        104,
        205,
        187,
        153,
        79
      ]
    },
    {
      "name": "projectCancelled",
      "discriminator": [
        243,
        51,
        59,
        74,
        192,
        234,
        193,
        146
      ]
    },
    {
      "name": "projectCreated",
      "discriminator": [
        192,
        10,
        163,
        29,
        185,
        31,
        67,
        168
      ]
    },
    {
      "name": "projectSettled",
      "discriminator": [
        86,
        248,
        40,
        128,
        172,
        174,
        148,
        198
      ]
    },
    {
      "name": "projectStarted",
      "discriminator": [
        77,
        144,
        52,
        238,
        93,
        216,
        112,
        253
      ]
    },
    {
      "name": "settlementClaimed",
      "discriminator": [
        85,
        215,
        38,
        31,
        127,
        50,
        230,
        74
      ]
    },
    {
      "name": "taskRemoved",
      "discriminator": [
        133,
        26,
        198,
        134,
        139,
        207,
        130,
        240
      ]
    },
    {
      "name": "taskReviewed",
      "discriminator": [
        135,
        102,
        245,
        163,
        41,
        33,
        200,
        134
      ]
    },
    {
      "name": "taskSaved",
      "discriminator": [
        90,
        198,
        178,
        217,
        173,
        205,
        112,
        111
      ]
    },
    {
      "name": "taskSubmitted",
      "discriminator": [
        39,
        29,
        92,
        117,
        184,
        101,
        14,
        126
      ]
    },
    {
      "name": "taskTakenOver",
      "discriminator": [
        132,
        99,
        58,
        85,
        113,
        19,
        131,
        100
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "invalidTeamSize",
      "msg": "Team size must be between 2 and 6"
    },
    {
      "code": 6001,
      "name": "depositTooSmall",
      "msg": "Deposit is below the minimum"
    },
    {
      "code": 6002,
      "name": "invalidDeadline",
      "msg": "Deadlines must be in the future and ordered"
    },
    {
      "code": 6003,
      "name": "invalidCleanupPeriod",
      "msg": "Cleanup period is out of range"
    },
    {
      "code": 6004,
      "name": "invalidStatus",
      "msg": "Project is not in the required status"
    },
    {
      "code": 6005,
      "name": "invalidTaskStatus",
      "msg": "Task is not in the required status"
    },
    {
      "code": 6006,
      "name": "notLeader",
      "msg": "Only the leader can do this"
    },
    {
      "code": 6007,
      "name": "notMember",
      "msg": "Not a project member"
    },
    {
      "code": 6008,
      "name": "alreadyMember",
      "msg": "Already a project member"
    },
    {
      "code": 6009,
      "name": "projectFull",
      "msg": "Project is full"
    },
    {
      "code": 6010,
      "name": "depositWindowClosed",
      "msg": "Deposit window has closed"
    },
    {
      "code": 6011,
      "name": "teamNotFull",
      "msg": "Every seat must be filled before locking members"
    },
    {
      "code": 6012,
      "name": "tooManyTasks",
      "msg": "Too many tasks"
    },
    {
      "code": 6013,
      "name": "pointsOutOfRange",
      "msg": "Points must be between 1 and 100"
    },
    {
      "code": 6014,
      "name": "pointsTotalNot100",
      "msg": "Task points must total 100"
    },
    {
      "code": 6015,
      "name": "memberWithoutTask",
      "msg": "Every member needs at least one task"
    },
    {
      "code": 6016,
      "name": "agreementHashMismatch",
      "msg": "Agreement hash does not match the proposed agreement"
    },
    {
      "code": 6017,
      "name": "alreadySigned",
      "msg": "Already signed"
    },
    {
      "code": 6018,
      "name": "notAssignee",
      "msg": "Not the task assignee"
    },
    {
      "code": 6019,
      "name": "selfReview",
      "msg": "You cannot review your own task"
    },
    {
      "code": 6020,
      "name": "alreadyVoted",
      "msg": "Already reviewed this submission"
    },
    {
      "code": 6021,
      "name": "outsideWorkWindow",
      "msg": "Outside the submission and review window"
    },
    {
      "code": 6022,
      "name": "deadlineNotReached",
      "msg": "The deadline has not been reached"
    },
    {
      "code": 6023,
      "name": "cleanupNotEnded",
      "msg": "The cleanup period has not ended"
    },
    {
      "code": 6024,
      "name": "notTakeable",
      "msg": "This task cannot be taken over"
    },
    {
      "code": 6025,
      "name": "alreadyClaimed",
      "msg": "Settlement already claimed"
    },
    {
      "code": 6026,
      "name": "nothingToClaim",
      "msg": "Nothing to claim"
    },
    {
      "code": 6027,
      "name": "payoutExceedsPool",
      "msg": "Payout would exceed the deposited pool"
    },
    {
      "code": 6028,
      "name": "vaultBelowRent",
      "msg": "Vault would fall below rent-exempt balance"
    },
    {
      "code": 6029,
      "name": "accountMismatch",
      "msg": "Account does not match"
    },
    {
      "code": 6030,
      "name": "mathOverflow",
      "msg": "Math overflow"
    },
    {
      "code": 6031,
      "name": "notCancellable",
      "msg": "Project cannot be cancelled: it has started or its deadline has not passed"
    }
  ],
  "types": [
    {
      "name": "agreementProposed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "agreementHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "version",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "agreementSigned",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "agreementHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "changesRequested",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          }
        ]
      }
    },
    {
      "name": "cleanupStarted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "cleanupEndsAt",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "depositWithdrawn",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "memberInfo",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "wallet",
            "type": "pubkey"
          },
          {
            "name": "deposited",
            "type": "u64"
          },
          {
            "name": "points",
            "docs": [
              "원래 배정받은 포인트 (합의서 확정 후 고정)"
            ],
            "type": "u16"
          },
          {
            "name": "taskCount",
            "type": "u16"
          },
          {
            "name": "donePoints",
            "docs": [
              "원래 배정받은 태스크 중 본인이 끝낸 포인트"
            ],
            "type": "u16"
          },
          {
            "name": "refunded",
            "docs": [
              "승인된 태스크로 받은 금액 (인수 보상 포함)"
            ],
            "type": "u64"
          },
          {
            "name": "signed",
            "type": "bool"
          },
          {
            "name": "claimed",
            "type": "bool"
          },
          {
            "name": "settlement",
            "docs": [
              "claim_settlement로 받은 금액"
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "memberJoined",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "deposited",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "membersLocked",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "pool",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "project",
      "docs": [
        "프로젝트 = 보증금 금고. 예치된 lamports는 이 PDA 계정에 쌓인다 (rent-exempt 최소액 + 미지급 보증금)"
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "leader",
            "type": "pubkey"
          },
          {
            "name": "projectId",
            "docs": [
              "생성자가 고르는 id (오프체인 DB의 프로젝트 키로도 쓴다)"
            ],
            "type": "u64"
          },
          {
            "name": "metaHash",
            "docs": [
              "오프체인 프로젝트 정보(이름·설명 등)의 sha256"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "depositLamports",
            "docs": [
              "1인 보증금"
            ],
            "type": "u64"
          },
          {
            "name": "teamSize",
            "type": "u8"
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "projectStatus"
              }
            }
          },
          {
            "name": "createdAt",
            "type": "i64"
          },
          {
            "name": "depositDeadline",
            "docs": [
              "이 시각까지 참여(입금) 가능"
            ],
            "type": "i64"
          },
          {
            "name": "deadline",
            "docs": [
              "작업 마감. 이후 end_work_period로 정리 기간 시작"
            ],
            "type": "i64"
          },
          {
            "name": "cleanupPeriod",
            "docs": [
              "정리 기간 길이 (초)"
            ],
            "type": "i64"
          },
          {
            "name": "cleanupEndsAt",
            "docs": [
              "정리 기간 종료 시각 (Cleanup 진입 시 설정)"
            ],
            "type": "i64"
          },
          {
            "name": "pool",
            "docs": [
              "확정된 보증금 풀 = 1인 보증금 × 인원 (lock_members 시점에 고정)"
            ],
            "type": "u64"
          },
          {
            "name": "paidOut",
            "docs": [
              "지금까지 금고에서 나간 금액 (태스크 환급 + 정산금). 항상 pool 이하"
            ],
            "type": "u64"
          },
          {
            "name": "taskCount",
            "docs": [
              "다음 태스크 index (삭제해도 줄지 않는다)"
            ],
            "type": "u32"
          },
          {
            "name": "liveTasks",
            "docs": [
              "삭제되지 않은 태스크 수"
            ],
            "type": "u32"
          },
          {
            "name": "totalPoints",
            "docs": [
              "살아 있는 태스크 포인트 합계 (합의서 확정 시 100이어야 함)"
            ],
            "type": "u16"
          },
          {
            "name": "agreementHash",
            "docs": [
              "서명 대상 합의서 해시 (propose_agreement에서 기록, sign_agreement에서 일치 확인)"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "agreementVersion",
            "docs": [
              "합의서를 다시 제안할 때마다 1 증가"
            ],
            "type": "u32"
          },
          {
            "name": "settlementPool",
            "docs": [
              "settle_project 시점의 남은 금액 (미완료 태스크 몫 + 나눗셈 나머지)"
            ],
            "type": "u64"
          },
          {
            "name": "recipients",
            "docs": [
              "정산금을 받을 인원 (완료자 수, 완료자가 없으면 전원)"
            ],
            "type": "u8"
          },
          {
            "name": "settleAll",
            "docs": [
              "완료자가 없어 전원에게 나누는지"
            ],
            "type": "bool"
          },
          {
            "name": "claimedRecipients",
            "type": "u8"
          },
          {
            "name": "settlementPaid",
            "type": "u64"
          },
          {
            "name": "members",
            "type": {
              "vec": {
                "defined": {
                  "name": "memberInfo"
                }
              }
            }
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "projectCancelled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "pool",
            "docs": [
              "반환할 보증금 총액 (Recruiting이면 취소 시점의 실제 예치 합계로 고정)"
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "projectCreated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "leader",
            "type": "pubkey"
          },
          {
            "name": "projectId",
            "type": "u64"
          },
          {
            "name": "depositLamports",
            "type": "u64"
          },
          {
            "name": "teamSize",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "projectSettled",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "settlementPool",
            "type": "u64"
          },
          {
            "name": "recipients",
            "type": "u8"
          },
          {
            "name": "settleAll",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "projectStarted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "agreementHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "projectStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "recruiting"
          },
          {
            "name": "agreement"
          },
          {
            "name": "signing"
          },
          {
            "name": "active"
          },
          {
            "name": "cleanup"
          },
          {
            "name": "settled"
          },
          {
            "name": "cancelled"
          }
        ]
      }
    },
    {
      "name": "settlementClaimed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "member",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "task",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u32"
          },
          {
            "name": "assignee",
            "docs": [
              "현재 담당자 (인수되면 바뀐다)"
            ],
            "type": "pubkey"
          },
          {
            "name": "originalAssignee",
            "docs": [
              "인수된 경우 원래 담당자"
            ],
            "type": {
              "option": "pubkey"
            }
          },
          {
            "name": "points",
            "type": "u16"
          },
          {
            "name": "contentHash",
            "docs": [
              "오프체인 태스크 내용(제목·설명·완료 기준·마감일)의 sha256"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "status",
            "type": {
              "defined": {
                "name": "taskStatus"
              }
            }
          },
          {
            "name": "submissionHash",
            "docs": [
              "오프체인 제출물(링크·메모·파일)의 sha256. 미제출이면 0"
            ],
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          },
          {
            "name": "submittedAt",
            "type": "i64"
          },
          {
            "name": "approvals",
            "docs": [
              "현재 제출에 승인한 멤버 (members index 비트마스크). 반려되면 0"
            ],
            "type": "u8"
          },
          {
            "name": "rejectCount",
            "type": "u8"
          },
          {
            "name": "refunded",
            "docs": [
              "승인 시 담당자에게 지급된 금액"
            ],
            "type": "u64"
          },
          {
            "name": "doneAt",
            "type": "i64"
          },
          {
            "name": "payer",
            "docs": [
              "계정 생성 비용을 낸 사람 (remove_task 시 rent 반환 대상)"
            ],
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "taskRemoved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "task",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "taskReviewed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "task",
            "type": "pubkey"
          },
          {
            "name": "reviewer",
            "type": "pubkey"
          },
          {
            "name": "approved",
            "type": "bool"
          },
          {
            "name": "approvals",
            "type": "u8"
          },
          {
            "name": "refunded",
            "docs": [
              "이번 승인으로 완료되어 지급된 금액 (아니면 0)"
            ],
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "taskSaved",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "task",
            "type": "pubkey"
          },
          {
            "name": "index",
            "type": "u32"
          },
          {
            "name": "assignee",
            "type": "pubkey"
          },
          {
            "name": "points",
            "type": "u16"
          },
          {
            "name": "contentHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "taskStatus",
      "type": {
        "kind": "enum",
        "variants": [
          {
            "name": "todo"
          },
          {
            "name": "inReview"
          },
          {
            "name": "done"
          }
        ]
      }
    },
    {
      "name": "taskSubmitted",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "task",
            "type": "pubkey"
          },
          {
            "name": "assignee",
            "type": "pubkey"
          },
          {
            "name": "submissionHash",
            "type": {
              "array": [
                "u8",
                32
              ]
            }
          }
        ]
      }
    },
    {
      "name": "taskTakenOver",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "project",
            "type": "pubkey"
          },
          {
            "name": "task",
            "type": "pubkey"
          },
          {
            "name": "from",
            "type": "pubkey"
          },
          {
            "name": "to",
            "type": "pubkey"
          }
        ]
      }
    }
  ]
};
