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
              "Points originally assigned (fixed once the agreement is signed)"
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
              "Points of the originally assigned tasks the member finished personally"
            ],
            "type": "u16"
          },
          {
            "name": "refunded",
            "docs": [
              "Amount received from approved tasks (including takeover rewards)"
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
              "Amount received through claim_settlement"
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
        "Project = deposit vault. Deposited lamports accumulate in this PDA account (rent-exempt minimum + unpaid deposits)"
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
              "id chosen by the creator (also the project key in the off-chain DB)"
            ],
            "type": "u64"
          },
          {
            "name": "metaHash",
            "docs": [
              "sha256 of the off-chain project info (name, description, ...)"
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
              "Deposit per person"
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
              "Joining (depositing) is allowed until this time"
            ],
            "type": "i64"
          },
          {
            "name": "deadline",
            "docs": [
              "Work deadline. After it, end_work_period starts the cleanup period"
            ],
            "type": "i64"
          },
          {
            "name": "cleanupPeriod",
            "docs": [
              "Cleanup period length (seconds)"
            ],
            "type": "i64"
          },
          {
            "name": "cleanupEndsAt",
            "docs": [
              "End of the cleanup period (set when entering Cleanup)"
            ],
            "type": "i64"
          },
          {
            "name": "pool",
            "docs": [
              "Locked deposit pool = deposit per person × members (fixed at lock_members)"
            ],
            "type": "u64"
          },
          {
            "name": "paidOut",
            "docs": [
              "Total paid out of the vault so far (task refunds + settlement). Always ≤ pool"
            ],
            "type": "u64"
          },
          {
            "name": "taskCount",
            "docs": [
              "Next task index (never decreases on removal)"
            ],
            "type": "u32"
          },
          {
            "name": "liveTasks",
            "docs": [
              "Number of tasks not removed"
            ],
            "type": "u32"
          },
          {
            "name": "totalPoints",
            "docs": [
              "Total points of live tasks (must be 100 when the agreement is proposed)"
            ],
            "type": "u16"
          },
          {
            "name": "agreementHash",
            "docs": [
              "Agreement hash to sign (recorded by propose_agreement, checked by sign_agreement)"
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
              "Incremented each time the agreement is proposed again"
            ],
            "type": "u32"
          },
          {
            "name": "settlementPool",
            "docs": [
              "Amount left at settle_project (unfinished task shares + division remainders)"
            ],
            "type": "u64"
          },
          {
            "name": "recipients",
            "docs": [
              "Number of settlement recipients (completers, or everyone if none)"
            ],
            "type": "u8"
          },
          {
            "name": "settleAll",
            "docs": [
              "Whether it is split among everyone because nobody completed"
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
              "Total deposits to return (in Recruiting, fixed to the actual deposits at cancel time)"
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
              "Current assignee (changes on takeover)"
            ],
            "type": "pubkey"
          },
          {
            "name": "originalAssignee",
            "docs": [
              "Original assignee if taken over"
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
              "sha256 of the off-chain task content (title, description, completion criteria, due date)"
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
              "sha256 of the off-chain submission (link, note, file). 0 if not submitted"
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
              "Members who approved the current submission (members index bitmask). 0 after a rejection"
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
              "Amount paid to the assignee on approval"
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
              "Who paid for the account (receives the rent back on remove_task)"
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
              "Amount paid because this approval completed the task (0 otherwise)"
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
